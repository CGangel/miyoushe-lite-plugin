# 米游社 Lite 插件

米游社 Lite 插件是从 `xiaoyao-cvs-plugin` 中抽离的轻量登录插件，仅保留米游社登录与凭据管理功能，适配 TRSS-Yunzai 的 `class extends plugin` 加载方式。

## 来源与致谢

本插件所有源码均来自 [ctrlcvs/xiaoyao-cvs-plugin](https://github.com/ctrlcvs/xiaoyao-cvs-plugin)，仅做轻量化抽离、目录整理与 TRSS-Yunzai 适配。

感谢 `xiaoyao-cvs-plugin` 原作者及贡献者提供的米游社登录、stoken、Cookie 相关实现。

## 功能

- `#扫码登录` / `#二维码登录`：使用米游社扫码获取并绑定 `stoken` 与 `ck`
- `#账号密码登录`：私聊按提示发送账号密码，完成登录并绑定
- 私聊发送 `stuid=...;stoken=...;mid=...;ltoken=...;`：手动绑定 `stoken`
- 私聊发送包含 `login_ticket` 的 Cookie：自动换取并保存 `stoken`
- `#刷新ck` / `#更新ck`：使用已保存的 `stoken` 刷新并绑定 Cookie
- `#获取ck`：私聊导出刷新后的 Cookie
- `#更新抽卡记录`：使用 `stoken` 生成原神抽卡记录 `authkey`，并调用 TRSS-Yunzai 的 genshin 抽卡记录模块更新本地记录
- `#获取抽卡记录` / `#导出抽卡记录`：私聊导出原神抽卡记录链接
- `#我的stoken`：私聊查看当前保存的 `stoken`
- `#删除stoken` / `#删除sk`：删除当前保存的 `stoken`
- `getRefreshedCookieAndStoken(userId)`：为其他插件提供刷新后的 Cookie 与 stoken 数据

## 安装方法

在 Yunzai 目录下执行：

```bash
git clone https://github.com/CGangel/miyoushe-lite-plugin.git ./plugins/miyoushe-lite-plugin/
```

安装完成后重启 TRSS-Yunzai。

## 使用方法

1. 将插件目录放在 `plugins/miyoushe-lite-plugin`。
2. 重启 TRSS-Yunzai。
3. 发送 `#扫码登录`，使用米游社扫码完成绑定。
4. 如需账号密码登录，私聊发送 `#账号密码登录`，再按提示发送 `账号xxx,密码xxx`。
5. 如需手动绑定，私聊直接发送 `stuid=...;stoken=...;mid=...;ltoken=...;`。
6. Cookie 失效后可发送 `#刷新ck` 自动刷新并重新绑定，或私聊发送 `#获取ck` 导出 Cookie。
7. 如需更新抽卡记录，发送 `#更新抽卡记录`；如只需要链接，私聊发送 `#获取抽卡记录` 或 `#导出抽卡记录`。

## 说明

本插件未包含图鉴、地图、米游币签到、云原神、充值等非登录/抽卡授权链路。
