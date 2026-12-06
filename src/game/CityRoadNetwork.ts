import type { MapZoneId } from '../types';

/**
 * 复杂立体都市开放路网系统（十字路口 + S弯道 + 高架桥坡道 + 斑马线行人 + A* 实时导航）
 * 坐标系：X 东西向（右正），Z 南北向（前负），Y 竖直高度（高架桥最高 5.2m）
 */

export interface RoadNode {
  id: string;
  x: number;
  z: number;
  y: number; // 高架节点高度 > 0
  kind: 'intersection' | 'curve' | 'overpass' | 'landmark';
  zoneId: MapZoneId;
  hasTrafficLight: boolean;
  /** 路口红绿灯相位偏移（秒） */
  lightPhaseOffset: number;
  name?: string;
}

export interface RoadSegment {
  id: string;
  from: string;
  to: string;
  /** 折线采样点（支持直线、S型弯道与高架坡道平滑插值！） */
  points: Array<{ x: number; y: number; z: number }>;
  length: number;
  width: number; // 双向道路总宽（标准 14m = 双方向各 2 车道）
  speedLimit: number;
  isOverpass: boolean;
  isCurved: boolean;
  zoneId: MapZoneId;
  hasSpeedCamera?: { t: number; x: number; y: number; z: number; side: 'left' | 'right' };
  hasCrosswalk?: boolean;
}

export interface NavInstruction {
  /** 下一步动作图标与简明文字 */
  turnType: 'straight' | 'left' | 'right' | 'arrive' | 'uturn';
  distanceMeters: number;
  text: string;
}

/** 4x4 主城街区 + 东侧滨海弯道 + 南侧高架桥环线 */
const GRID_SPACING = 135; // 街区中心距 135m，路口频繁丰富且不局促
const ROAD_WIDTH = 14.0; // 双向四车道总宽 14m，单侧双车道 7m，每车道 3.5m

export class CityRoadNetwork {
  public readonly nodes = new Map<string, RoadNode>();
  public readonly segments: RoadSegment[] = [];
  public readonly adjacency = new Map<string, Array<{ to: string; seg: RoadSegment }>>();
  public readonly landmarks: Array<{ nodeId: string; name: string; zoneId: MapZoneId; x: number; y: number; z: number }> = [];

  constructor() {
    this.buildOpenCityMap();
  }

  private buildOpenCityMap(): void {
    // 1. 构建 4x4 立体城市节点（共 16 个核心路口，涵盖 CBD / 老城夜市 / 高架 / 滨海 / 盘山）
    // gx: 0..3 -> x = (gx - 1.5) * 135
    // gz: 0..3 -> z = (gz - 1.5) * 135
    const landmarkNames: Record<string, { name: string; zoneId: MapZoneId }> = {
      '0_0': { name: '盘山机场 T3 口', zoneId: 'mountain_airport' },
      '1_0': { name: '云雾观景匝道', zoneId: 'mountain_airport' },
      '2_0': { name: '星耀金融塔', zoneId: 'cbd' },
      '3_0': { name: '椰风海景广场', zoneId: 'coastal' },
      '0_1': { name: '老王小龙虾夜市', zoneId: 'night_market' },
      '1_1': { name: '高架中心枢纽', zoneId: 'viaduct' },
      '2_1': { name: '软件园地铁站', zoneId: 'cbd' },
      '3_1': { name: '日落灯塔沙滩', zoneId: 'coastal' },
      '0_2': { name: '红星老剧院街口', zoneId: 'night_market' },
      '1_2': { name: '跨江高架南桥头', zoneId: 'viaduct' },
      '2_2': { name: '国贸中央大道', zoneId: 'cbd' },
      '3_2': { name: '帆船海湾码头', zoneId: 'coastal' },
      '0_3': { name: '梧桐菜市胡同', zoneId: 'night_market' },
      '1_3': { name: '高铁南站北广场', zoneId: 'viaduct' },
      '2_3': { name: '瑞幸金融大厦', zoneId: 'cbd' },
      '3_3': { name: '碧海温泉度假村', zoneId: 'coastal' },
    };

    for (let gz = 0; gz < 4; gz++) {
      for (let gx = 0; gx < 4; gx++) {
        const id = `${gx}_${gz}`;
        const info = landmarkNames[id];
        const x = (gx - 1.5) * GRID_SPACING;
        const z = (gz - 1.5) * GRID_SPACING;
        // 中心 1_1 与 1_2 打造为高架枢纽（抬升 4.8m，相邻道路自然形成真实 3D 上下坡引桥！）
        const isOverpassNode = id === '1_1' || id === '1_2';
        const y = isOverpassNode ? 4.8 : 0;

        const node: RoadNode = {
          id,
          x,
          z,
          y,
          kind: isOverpassNode ? 'overpass' : 'intersection',
          zoneId: info.zoneId,
          hasTrafficLight: !isOverpassNode,
          lightPhaseOffset: (gx * 3.7 + gz * 5.3) % 16,
          name: info.name,
        };
        this.nodes.set(id, node);
        this.adjacency.set(id, []);
        this.landmarks.push({ nodeId: id, name: info.name, zoneId: info.zoneId, x, y, z });
      }
    }

    // 2. 连接横向与纵向道路（外圈海滨/盘山做成真实大曲率弧形弯道，高架衔接做成平滑 S 型坡道！）
    for (let gz = 0; gz < 4; gz++) {
      for (let gx = 0; gx < 4; gx++) {
        const curId = `${gx}_${gz}`;
        if (gx < 3) {
          const rightId = `${gx + 1}_${gz}`;
          // 北侧盘山与南侧大道加弯曲弧度，打破机械棋盘感！
          const curveBow = gz === 0 ? -18 : gz === 3 ? 16 : 0;
          this.addRoadSegment(curId, rightId, curveBow, 'horizontal');
        }
        if (gz < 3) {
          const downId = `${gx}_${gz + 1}`;
          // 最东侧滨海大道做成优美海湾 S 弯道，西侧夜市加微弯！
          const curveBow = gx === 3 ? 22 : gx === 0 ? -14 : 0;
          this.addRoadSegment(curId, downId, curveBow, 'vertical');
        }
      }
    }
  }

  private addRoadSegment(
    fromId: string,
    toId: string,
    curveBow: number,
    axis: 'horizontal' | 'vertical'
  ): void {
    const a = this.nodes.get(fromId)!;
    const b = this.nodes.get(toId)!;
    const isOverpass = a.y > 0 || b.y > 0;
    const isCurved = Math.abs(curveBow) > 1;

    // 采样 12 段生成平滑 3D 贝塞尔曲线（支持弯道 + 高架平滑缓坡！）
    const samples = 12;
    const points: Array<{ x: number; y: number; z: number }> = [];
    const midX = (a.x + b.x) / 2 + (axis === 'vertical' ? curveBow : 0);
    const midZ = (a.z + b.z) / 2 + (axis === 'horizontal' ? curveBow : 0);

    let length = 0;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const omt = 1 - t;
      const x = omt * omt * a.x + 2 * omt * t * midX + t * t * b.x;
      const z = omt * omt * a.z + 2 * omt * t * midZ + t * t * b.z;
      // 平滑余弦坡度插值（开上高架无台阶顿挫感！）
      const smoothT = 0.5 - 0.5 * Math.cos(t * Math.PI);
      const y = a.y + (b.y - a.y) * smoothT;
      if (i > 0) {
        const prev = points[i - 1];
        length += Math.hypot(x - prev.x, y - prev.y, z - prev.z);
      }
      points.push({ x, y, z });
    }

    const zoneId = b.zoneId;
    const speedLimit = isOverpass ? 85 : zoneId === 'night_market' ? 50 : zoneId === 'cbd' ? 65 : 75;
    const id = `${fromId}__${toId}`;

    // 在部分直道/高架中段放置测速电子眼
    let hasSpeedCamera: RoadSegment['hasSpeedCamera'];
    if ((isOverpass || zoneId === 'cbd' || zoneId === 'coastal') && (fromId.charCodeAt(0) + toId.charCodeAt(2)) % 2 === 0) {
      const midPt = points[Math.floor(samples / 2)];
      hasSpeedCamera = { t: 0.5, x: midPt.x, y: midPt.y, z: midPt.z, side: 'right' };
    }

    const seg: RoadSegment = {
      id,
      from: fromId,
      to: toId,
      points,
      length,
      width: ROAD_WIDTH,
      speedLimit,
      isOverpass,
      isCurved,
      zoneId,
      hasSpeedCamera,
      hasCrosswalk: !isOverpass,
    };

    this.segments.push(seg);
    this.adjacency.get(fromId)!.push({ to: toId, seg });
    this.adjacency.get(toId)!.push({ to: fromId, seg });
  }

  /** A* 算法规划任意两个地标之间的最短驾驶路径（返回有序平滑 3D 路径点） */
  public findPath(startNodeId: string, goalNodeId: string): {
    nodeIds: string[];
    waypoints: Array<{ x: number; y: number; z: number; nodeId?: string }>;
    totalMeters: number;
  } {
    if (!this.nodes.has(startNodeId) || !this.nodes.has(goalNodeId) || startNodeId === goalNodeId) {
      const n = this.nodes.get(startNodeId) ?? this.nodes.values().next().value!;
      return { nodeIds: [n.id], waypoints: [{ x: n.x, y: n.y, z: n.z, nodeId: n.id }], totalMeters: 0 };
    }

    const goal = this.nodes.get(goalNodeId)!;
    const open = new Set<string>([startNodeId]);
    const cameFrom = new Map<string, { prev: string; seg: RoadSegment }>();
    const gScore = new Map<string, number>([[startNodeId, 0]]);
    const fScore = new Map<string, number>([
      [startNodeId, Math.hypot(this.nodes.get(startNodeId)!.x - goal.x, this.nodes.get(startNodeId)!.z - goal.z)],
    ]);

    while (open.size > 0) {
      let current = '';
      let bestF = Infinity;
      for (const id of open) {
        const f = fScore.get(id) ?? Infinity;
        if (f < bestF) {
          bestF = f;
          current = id;
        }
      }
      if (current === goalNodeId) break;
      open.delete(current);

      for (const edge of this.adjacency.get(current) ?? []) {
        const tentG = (gScore.get(current) ?? Infinity) + edge.seg.length;
        if (tentG < (gScore.get(edge.to) ?? Infinity)) {
          cameFrom.set(edge.to, { prev: current, seg: edge.seg });
          gScore.set(edge.to, tentG);
          const tn = this.nodes.get(edge.to)!;
          fScore.set(edge.to, tentG + Math.hypot(tn.x - goal.x, tn.z - goal.z));
          open.add(edge.to);
        }
      }
    }

    // 回溯节点与采样点
    const nodeIds: string[] = [];
    const segChain: Array<{ seg: RoadSegment; forward: boolean }> = [];
    let cur = goalNodeId;
    while (cameFrom.has(cur)) {
      nodeIds.unshift(cur);
      const step = cameFrom.get(cur)!;
      segChain.unshift({ seg: step.seg, forward: step.seg.from === step.prev });
      cur = step.prev;
    }
    nodeIds.unshift(startNodeId);

    const waypoints: Array<{ x: number; y: number; z: number; nodeId?: string }> = [];
    let totalMeters = 0;
    for (const item of segChain) {
      totalMeters += item.seg.length;
      const pts = item.forward ? item.seg.points : [...item.seg.points].reverse();
      const endNodeId = item.forward ? item.seg.to : item.seg.from;
      for (let i = 0; i < pts.length; i++) {
        if (waypoints.length > 0 && i === 0) continue;
        waypoints.push({
          ...pts[i],
          nodeId: i === pts.length - 1 ? endNodeId : undefined,
        });
      }
    }

    return { nodeIds, waypoints, totalMeters };
  }

  /** 查询任意世界坐标 (x, z) 最近的道路信息（含平滑高架海拔 y、限速、偏离路面距离、道路切向） */
  public projectToNearestRoad(x: number, z: number): {
    segment: RoadSegment;
    closestX: number;
    closestY: number;
    closestZ: number;
    distFromCenter: number;
    tangentX: number;
    tangentZ: number;
    nearNode: RoadNode | null;
  } {
    let bestDistSq = Infinity;
    let bestSeg = this.segments[0];
    let bestX = 0;
    let bestY = 0;
    let bestZ = 0;
    let bestTx = 0;
    let bestTz = -1;

    for (const seg of this.segments) {
      const first=seg.points[0],last=seg.points[seg.points.length-1];
      // Curved roads bow at most 11 m beyond their end points.
      const dx=Math.max(0,Math.min(first.x,last.x)-12-x,x-Math.max(first.x,last.x)-12);
      const dz=Math.max(0,Math.min(first.z,last.z)-12-z,z-Math.max(first.z,last.z)-12);
      if(dx*dx+dz*dz>=bestDistSq)continue;
      const pts = seg.points;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const vx = p1.x - p0.x;
        const vz = p1.z - p0.z;
        const lenSq = vx * vx + vz * vz;
        const t = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((x - p0.x) * vx + (z - p0.z) * vz) / lenSq)) : 0;
        const cx = p0.x + vx * t;
        const cy = p0.y + (p1.y - p0.y) * t;
        const cz = p0.z + vz * t;
        const dSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestSeg = seg;
          bestX = cx;
          bestY = cy;
          bestZ = cz;
          const len = Math.sqrt(lenSq) || 1;
          bestTx = vx / len;
          bestTz = vz / len;
        }
      }
    }

    let nearNode: RoadNode | null = null;
    for (const node of this.nodes.values()) {
      if (Math.hypot(x - node.x, z - node.z) < 16) {
        nearNode = node;
        break;
      }
    }

    return {
      segment: bestSeg,
      closestX: bestX,
      closestY: bestY,
      closestZ: bestZ,
      distFromCenter: Math.sqrt(bestDistSq),
      tangentX: bestTx,
      tangentZ: bestTz,
      nearNode,
    };
  }

  /** 根据玩家当前位置、航向角与剩余导航路点，计算极其清晰明了的下一路口转向指引！ */
  public computeNextNavInstruction(
    px: number,
    pz: number,
    headingRad: number,
    waypoints: Array<{ x: number; y: number; z: number; nodeId?: string }>
  ): NavInstruction {
    if (waypoints.length === 0) {
      return { turnType: 'arrive', distanceMeters: 0, text: '已抵达目标' };
    }

    // 找到距离玩家最近的向前路径点索引
    let nearestIdx = 0;
    let minDist = Infinity;
    for (let i = 0; i < waypoints.length; i++) {
      const d = Math.hypot(waypoints[i].x - px, waypoints[i].z - pz);
      if (d < minDist) {
        minDist = d;
        nearestIdx = i;
      }
    }

    const last = waypoints[waypoints.length - 1];
    const distToEnd = Math.hypot(last.x - px, last.z - pz);
    if (distToEnd < 32) {
      return {
        turnType: 'arrive',
        distanceMeters: Math.round(distToEnd),
        text: `前方 ${Math.round(distToEnd)}m 靠右停车`,
      };
    }

    // 检查前进方向是否反了（需要掉头）
    const lookIdx = Math.min(waypoints.length - 1, nearestIdx + 2);
    const dx = waypoints[lookIdx].x - px;
    const dz = waypoints[lookIdx].z - pz;
    const fwdX = -Math.sin(headingRad);
    const fwdZ = -Math.cos(headingRad);
    const norm = Math.hypot(dx, dz) || 1;
    const dot = (dx * fwdX + dz * fwdZ) / norm;
    if (dot < -0.55) {
      return { turnType: 'uturn', distanceMeters: Math.round(distToEnd), text: '请掉头沿蓝线行驶' };
    }

    // 向前扫描下一个有明显角度转折的路口节点
    let accumDist = 0;
    for (let i = Math.max(1, nearestIdx); i < waypoints.length - 2; i++) {
      accumDist += Math.hypot(waypoints[i + 1].x - waypoints[i].x, waypoints[i + 1].z - waypoints[i].z);
      if (waypoints[i].nodeId && accumDist < 180) {
        const pPrev = waypoints[Math.max(0, i - 1)];
        const pCur = waypoints[i];
        const pNext = waypoints[Math.min(waypoints.length - 1, i + 2)];
        const v1x = pCur.x - pPrev.x;
        const v1z = pCur.z - pPrev.z;
        const v2x = pNext.x - pCur.x;
        const v2z = pNext.z - pCur.z;
        const l1 = Math.hypot(v1x, v1z) || 1;
        const l2 = Math.hypot(v2x, v2z) || 1;
        // 叉积判断左右转（在 XZ 平面 -Z 为前：cross > 0 表示左转，cross < 0 表示右转）
        const cross = (v1x * v2z - v1z * v2x) / (l1 * l2);
        const turnDot = (v1x * v2x + v1z * v2z) / (l1 * l2);

        if (turnDot < 0.72) {
          const d = Math.max(5, Math.round(accumDist));
          if (cross < 0) {
            return { turnType: 'left', distanceMeters: d, text: `${d}m 左转` };
          }
          return { turnType: 'right', distanceMeters: d, text: `${d}m 右转` };
        }
      }
    }

    return {
      turnType: 'straight',
      distanceMeters: Math.round(distToEnd),
      text: `沿蓝线直行 ${Math.round(distToEnd)}m`,
    };
  }

  /** 找离给定区域最近的节点 */
  public getNodesByZone(zoneId: MapZoneId): RoadNode[] {
    const matched = Array.from(this.nodes.values()).filter((n) => n.zoneId === zoneId);
    return matched.length > 0 ? matched : Array.from(this.nodes.values());
  }

  /** 查找离世界坐标最近的路口节点 */
  public findClosestNodeId(x: number, z: number): string {
    let bestId = '2_2';
    let bestDist = Infinity;
    for (const n of this.nodes.values()) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestDist) {
        bestDist = d;
        bestId = n.id;
      }
    }
    return bestId;
  }
}

export const cityRoadNetwork = new CityRoadNetwork();
