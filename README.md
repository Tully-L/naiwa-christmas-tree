# 奶蛙电子圣诞树

一棵由奶蛙堆成的 3D 圣诞树，单个 HTML 文件，离线可开。打开自动播放开场，随后在圣诞树、炸开、爱心、拼字之间轮流变换；也可以自己拼字、画画，和奶蛙互动。

在线体验：https://naiwa-christmas-tree-550.netlify.app

| 圣诞树 | 爱心 | 拼字 | 画画 |
|---|---|---|---|
| ![](docs/tree.jpg) | ![](docs/heart.jpg) | ![](docs/spell.jpg) | ![](docs/draw.jpg) |

## 玩法

- **拼字**：右下角「拼字」，输入最多 8 个字，奶蛙排成这几个字
- **画画**：右下角「画画」，在屏幕上画一笔，奶蛙沿笔画排好
- **鼠标晃过**：附近的奶蛙被拨开，移开后弹回
- **点奶蛙**：被点中的奶蛙蹦一下，叮一声
- **点星星**：放烟花，一串铃声
- **背景音乐**：点一下屏幕就开始放《Jingle Bells》（浏览器要求先点一下才能出声），全部用 WebAudio 现场合成，不带音频文件
- 底部工具栏：切换造型、换颜色、开关自动轮播、开关音乐

## 本地运行

直接双击 `index.html` 即可，不需要网络。

修改源码后重新打包：

```bash
npm install
npm run build   # src/ + assets/ -> index.html
npm test        # Playwright 冒烟 + 交互测试（需要本机 Chrome，可用 CHROME_PATH 指定）
```

## 结构

- `src/main.js`：three.js 场景、变形、开场与轮播、互动
- `src/shell.html`：页面外壳与工具栏
- `assets/`：奶蛙贴图
- `build.py`：esbuild 打包并把贴图内联成单文件
- `tests/`：自动化测试

## 致谢与版权

- 创意来自小红书笔记「奶蛙电子圣诞树」，本项目是粉丝向复刻。
- 奶蛙形象版权归原作者所有，贴图取自 [naiwahub](https://naiwahub.com)，仅作非商业粉丝创作使用；如权利人有异议请提 issue，会第一时间移除。
- 代码部分以 MIT 协议开源（不含 `assets/` 下的奶蛙形象）。
