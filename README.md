# 顺风老司机 · 晴汐港

开一辆奶油顶的黄色出租车，在海边小镇接六位有故事的乘客。第一单从海盐面包房出发，经过钟楼与拱桥，把早餐送到灯塔。也可以先自由兜风。[打开游戏](https://cxcboss.github.io/shunfeng-driver/)

## 怎么开

- 手机横屏，左手按左右箭头转向，右手按油门和刹车。方向盘中央是喇叭，停稳后点挡位可切换 D 和 R。
- 桌面用方向键或 WASD 驾驶，空格刹车，R 换挡，H 鸣笛，C 切换车内与跟车镜头，Esc 暂停。
- 跟随路面箭头和路口指引，在金色停靠线内松油门并停稳。接到乘客后，导航会指向下车点。送达可收集地标印画，平稳行驶或及时赶上渡船有额外小费。连续三次重碰会结束本单，可以重新接单。
- 印章和车资保存在当前浏览器。暂停菜单里的“回到安全车道”可以扶正车辆。

## 开发

`npm ci` 安装依赖，`npm run dev` 本地试玩，`npm test` 运行回归测试，`npm run build` 生成 GitHub Pages 的静态文件。

新作从 `harbor/main.js` 启动。路网、坡度和停车点由 `harbor/town.js` 定义。驾驶、交通和接送在 `harbor/game.js` 与 `harbor/traffic.js` 中更新，渲染与控制使用同一组路面和车辆尺寸。[美术和素材来源](harbor/assets/CREDITS.md)

旧版完整保存在 [archive/pre-harbor-3a1a0fa](https://github.com/cxcboss/shunfeng-driver/tree/archive/pre-harbor-3a1a0fa)。
