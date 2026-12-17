# cf-keystone 面板（前端）

> 如果这个面板对你有帮助，点个 ⭐ Star 收藏一下，就是最大的感谢。

cf-keystone 的管理面板：纯静态页面（HTML/CSS/JS），没有构建步骤，不需要服务器。面板本身不存你的配置，配置存在你自己 Cloudflare 账号的 KV 里，面板只是隔着浏览器去读写它。

## 一键部署到 Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/shixiong-works/cf-keystone-panel&project-name=keystone-panel&repository-name=cf-keystone-panel)

点上面的按钮，用 GitHub 登录 Vercel，一路确认即可。部署完 Vercel 会给你一个 `xxx.vercel.app` 地址，打开就是面板。

说明：

- 这是静态站，Vercel 导入时框架选 **Other**，构建命令、安装命令都留空（仓库里的 `vercel.json` 已经写死，不用改）。
- 不绑自定义域名也能用，只是 `vercel.app` 地址在某些网络下打开慢或打不开；想长期用，建议按下面绑自己的域名。

### 新手容易卡住的几个点（实测）

- **导入框要填完整仓库地址**：如果页面让你填仓库，填 `https://github.com/shixiong-works/cf-keystone-panel` 这一整串，只填仓名 `cf-keystone-panel` 会报「无效的存储库 URL」。
- **私有存储库名称别跟正式仓重名**：创建时右边那个名称是 Vercel 在你 GitHub 名下新建的副本仓，换个名字，比如 `keystone-panel-test`，免得跟正式的 `cf-keystone-panel` 分不清。
- **项目建在谁名下，看 Vercel 连的是哪个 GitHub 号**：Vercel 连着哪个 GitHub 账号，项目和副本仓就建在那个账号下面。想建在哪个号，先确认 Vercel 里连的是它。
- **框架选 Other，构建命令留空**：这是静态站，不用填构建/安装命令，仓库里的 `vercel.json` 已经写好，页面上保持默认一路确认即可。
- **部署完点「访问」验一遍**：打开面板页面，确认能看到后端列表、订阅链接旁有「显示二维码」按钮，才算真部署成功。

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

---

## 致谢前人

我们是踩着前人的路走到这里的，不是自己爬起来的。

感谢 cmliu（cmliussss）的 edgetunnel 与长期维护的公共中转，把光照了出去；感谢 Joey 的面板思路、xmwengxing 的 CFPilot 开先河之举，以及 eooce 等开源作者在机制上的启发。还有许多叫不上名字、把教程和经验留在公开处的人。

后人记得你们。愿后来的人，也能踩着我们的路，少走一点弯路。
