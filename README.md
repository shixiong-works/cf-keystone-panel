# cf-keystone 面板（前端）

cf-keystone 的管理面板：纯静态页面（HTML/CSS/JS），没有构建步骤，不需要服务器。面板本身不存你的配置，配置存在你自己 Cloudflare 账号的 KV 里，面板只是隔着浏览器去读写它。

## 一键部署到 Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/shixiong-works/cf-keystone-panel&project-name=keystone-panel&repository-name=cf-keystone-panel)

点上面的按钮，用 GitHub 登录 Vercel，一路确认即可。部署完 Vercel 会给你一个 `xxx.vercel.app` 地址，打开就是面板。

说明：

- 这是静态站，Vercel 导入时框架选 **Other**，构建命令、安装命令都留空（仓库里的 `vercel.json` 已经写死，不用改）。
- 不绑自定义域名也能用，只是 `vercel.app` 地址在某些网络下打开慢或打不开；想长期用，建议按下面绑自己的域名。

## 绑自定义域名（自己动手，几分钟）

1. 打开 Vercel 里这个项目的 **Settings → Domains**，输入你想用的域名（比如 `panel.你的域名`），点 **Add**。
2. Vercel 会告诉你要加一条 DNS 记录，一般是 CNAME 指向 `cname.vercel-dns.com`（以页面上显示的为准）。
3. 去你的域名 DNS 服务商（比如 Cloudflare）加这条 CNAME 记录；如果在 Cloudflare，代理状态选**灰云（仅 DNS）**，不要开橙云代理。
4. 回到 Vercel 的 Domains 页面等验证通过、证书签发好（一般几分钟）。如果一直显示待验证，点域名旁边的 **Refresh** 手动刷新一次，不要干等。
5. 验证通过后，用你的域名打开面板即可。

## 怎么用

1. 打开面板，填入后端地址（你的 Worker 域名）和管理密钥，点连接。
2. 在面板里管理节点、优选地址、订阅；订阅链接旁边有「显示二维码」，手机扫码即可导入订阅。
3. 面板只和你自己的后端通信，不经过任何第三方服务器。

## 相关

- 后端与本地一键部署工具：[cf-keystone](https://github.com/shixiong-works/cf-keystone)
- 博客教程：https://shixiong.is-a.si/blog/
- 导航：https://shixiong.is-a.si/
