import { describe, expect, it } from 'vitest';
import { cityRoadNetwork } from '../src/game/CityRoadNetwork';

describe('开放复杂立体路网与 A* 实时导航', () => {
  it('包含 16 个路口、弯道与抬升高架枢纽节点', () => {
    expect(cityRoadNetwork.nodes.size).toBe(16);
    expect(cityRoadNetwork.segments.length).toBeGreaterThanOrEqual(24);
    expect(cityRoadNetwork.segments.some((s) => s.isOverpass)).toBe(true);
    expect(cityRoadNetwork.segments.some((s) => s.isCurved)).toBe(true);

    const overpassNode = cityRoadNetwork.nodes.get('1_1')!;
    expect(overpassNode.y).toBeGreaterThan(4);
  });

  it('A* 能跨多路口与高架规划出连通路径并给出清晰转向导航指令', () => {
    const path = cityRoadNetwork.findPath('0_0', '3_3');
    expect(path.nodeIds[0]).toBe('0_0');
    expect(path.nodeIds[path.nodeIds.length - 1]).toBe('3_3');
    expect(path.waypoints.length).toBeGreaterThan(20);
    expect(path.totalMeters).toBeGreaterThan(600);

    const start = path.waypoints[0];
    const next = path.waypoints[1];
    const heading = Math.atan2(-(next.x - start.x), -(next.z - start.z));
    const nav = cityRoadNetwork.computeNextNavInstruction(start.x, start.z, heading, path.waypoints);
    expect(['straight', 'left', 'right', 'arrive']).toContain(nav.turnType);
    expect(nav.text.length).toBeGreaterThan(0);
  });

  it('投影到高架路段时能正确返回抬升海拔 y', () => {
    const overpassNode = cityRoadNetwork.nodes.get('1_1')!;
    const proj = cityRoadNetwork.projectToNearestRoad(overpassNode.x, overpassNode.z);
    expect(proj.closestY).toBeGreaterThan(4);
  });
});
