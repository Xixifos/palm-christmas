# 握在手心的圣诞星河

用电脑或手机的前置摄像头做手势，就能把一堆礼盒、彩球和星星收成一棵圣诞树，再把它们散进夜空里的旋涡。

线上体验：[christmas.xiyannan.work](https://christmas.xiyannan.work) · [christmas.xixifos.online](https://christmas.xixifos.online)

![欢迎页](docs/welcome.png)

![礼盒堆成的圣诞树](docs/tree.png)

![张掌后礼物散进旋涡](docs/vortex.png)

![捏合后从礼堆里飞出你的照片](docs/reveal.png)

使用的照片只运行在本地，关闭网页即清空，摄像头只识别手势，不会上传任何内容。

## 三种手势

把一只手放到前置摄像头前。画面会镜像，左右和照镜子一样。镜头预览默认关闭，需要时再点「镜头预览」。

| 手势 | 效果 |
| --- | --- |
| 握拳 | 礼盒和挂饰被吸回去，收成一棵静止的圣诞树 |
| 张开手掌 | 它们散开，顺着旋涡一直转，不会散完就停住 |
| 捏合（拇指尖碰上食指尖） | 从礼堆里飞出一份包装好的礼物，停在画面正中 |

上传照片之后，捏合飞出的就会变成你选的那张方形照片。

手势做了平滑和短暂防抖，避免在两种姿势之间闪烁。识别用的是 TensorFlow.js 的 [Hand Pose Detection](https://github.com/tensorflow/tfjs-models/tree/master/hand-pose-detection) lite 模型（21 个关键点），模型放在 `public/handpose/`，完全在本机运行。官方模型负责找出手的位置，张掌、握拳和捏合是按关键点关系判断的；捏合看的是拇指尖和食指尖的距离。

没有摄像头时，可以用键盘预览：`F` 成树，`O` 旋涡，按住 `P` 揭晓。

## 照片

上传是可选的。

1. 点「直接开始」会跳过照片。之后捏合，飞出来的是一份包装好的礼物。
2. 点「选择照片」后，先在正方形框里拖动、缩放，看清构图，再点「确认使用」。取消或重新选择都不会把没确认的图片用上。
3. 开始之后仍可以「更换照片」或「改回礼物」。

照片只在这一页的内存里读入并缩小。最长边超过约 1280 像素时会先缩小。确认后的图不会上传，不会写入本地存储，也不会发给任何服务器。关掉或刷新页面就清空了。

## 本地运行

需要 Node.js 18 或更新版本。

```bash
npm install
npm run dev
```

然后用浏览器打开 [http://localhost:47321](http://localhost:47321)。请用桌面版 Chrome、Edge，或手机上的 Chrome / Safari / 微信内置浏览器。

摄像头只有在 **localhost** 或 **HTTPS** 下才能打开。直接双击打开 HTML（`file://`）拿不到摄像头权限。点「直接开始」或「确认使用」之后，浏览器才会请求镜头权限。

`public/handpose/` 里的检测模型已经包含在仓库中。`npm install` 还会把 TensorFlow.js 的 WASM 后端复制到同一目录。

## 用手机打开本地开发服务

手机上的 `localhost` 指的是手机自己，不是你的电脑。普通的局域网地址（例如 `http://192.168.1.20:47321`）不是安全上下文，手机浏览器会拒绝摄像头。

同一 Wi-Fi 下：

```bash
npm run dev:https
```

然后用电脑的局域网 IP 访问，例如 `https://192.168.1.20:47321`。证书是开发用的自签证书：

- Android Chrome 一般可以在警告页里选择继续访问。
- iPhone Safari 对自签证书更严，可能要先在系统里信任这张证书，否则镜头仍打不开。

电脑查看 IP：Windows 用 `ipconfig`，macOS / Linux 用 `ip addr` 或 `ifconfig`。

电脑自己继续用 `npm run dev` 的 `http://localhost:47321` 即可，不必开 HTTPS。

要直接发给别人玩，用上面的线上地址即可。

## 其他

- 不需要后端、账号或统计。
- 装饰用实例化网格和着色器一起动，避免每帧逐个改几百个物体。如果帧率持续偏低，页面会自动把分辨率降下来。
- 构建：`npm run build`，预览：`npm run preview`。
- 手势分类测试：`npm test`。
- 开发时在地址后加 `?debug` 可查看当前推理后端和每帧耗时；加 `?backend=wasm`、`webgl` 或 `cpu` 可强制指定后端。

手势里的张掌 / 握拳 / 捏合评分，改编自 MIT 许可的 [hand-gesture-kit](https://github.com/abouchedidxcode/open-source-hands)。许可证全文在 `src/gestures/features.ts`。
