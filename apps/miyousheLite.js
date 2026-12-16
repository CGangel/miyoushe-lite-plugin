import plugin from "../../../lib/plugins/plugin.js"
import GenshinUser from "../../genshin/model/user.js"
import MiyousheLogin, { QR_VISIBLE_SECONDS } from "../model/miyousheLogin.js"
import { buildQrSvg } from "../model/qrCode.js"
import User from "../model/user.js"
import store from "../model/stokenStore.js"
import utils from "../model/utils.js"

const PLUGIN_KEY = "miyoushe-lite-plugin"

export class miyousheLite extends plugin {
  constructor(e) {
    super({
      name: "米游社Lite",
      dsc: "米游社扫码登录、账号密码登录、stoken/ck 管理",
      event: "message",
      priority: 50,
      rule: [
        {
          reg: "^#(扫码|二维码|辅助)(登录|绑定|登陆)$",
          fnc: "qrCodeLogin",
        },
        {
          reg: "^#(账号|密码)(密码)?(登录|绑定|登陆)$",
          fnc: "UserPassMsg",
        },
        {
          reg: "^账号(.*)密码(.*)$",
          event: "message.private",
          fnc: "UserPassLogin",
        },
        {
          reg: "^(.*)stoken=(.*)$",
          fnc: "bindStoken",
        },
        {
          reg: "^(.*)login_ticket=(.*)$",
          fnc: "bindLogin_ticket",
        },
        {
          reg: "^#*我的stoken$",
          fnc: "mytoken",
        },
        {
          reg: "^#*删除(我的)*(stoken|sk)$",
          fnc: "delSign",
        },
        {
          reg: "^#*(刷新|更新|获取)(ck|cookie)$",
          fnc: "updCookie",
        },
        {
          reg: "^#*(更新|获取|导出)抽卡记录$",
          fnc: "gclog",
        },
        {
          reg: "^#*(米游社|cookies|米游币|stoken|Stoken)(帮助|教程|绑定)$",
          fnc: "cookiesDocHelp",
        },
      ],
    })
  }

  accept() {
    if (!this.e.msg) return false
    if (/(stoken=|login_ticket=)/.test(this.e.msg)) return true
    return false
  }

  async qrCodeLogin() {
    const login = new MiyousheLogin(this.e)
    let res = await login.qrCodeLogin()
    if (!res?.data) return true

    const msg = [segment.at(this.e.user_id), "\n请扫码以完成绑定\n"]
    const qrSvg = buildQrSvg(res.data.url)
    const qrImage = await this.e.runtime?.render(
      PLUGIN_KEY,
      "qrCode/index",
      { url: res.data.url, qrSvg },
      { retType: "base64" },
    )
    msg.push(qrImage || res.data.url)
    const reply = await this.reply(msg)
    utils.recallMsg(this.e, reply, QR_VISIBLE_SECONDS)

    res = await login.getQrCode(res.data.ticket)
    if (!res) return true
    await this.bindSkCK(res)
    return true
  }

  async UserPassMsg() {
    if (!this.e.isPrivate) return false
    const login = new MiyousheLogin(this.e)
    await login.userPassMsg()
    return true
  }

  async UserPassLogin() {
    if (!this.e.isPrivate) return false
    const login = new MiyousheLogin(this.e)
    const res = await login.userPassLogin()
    if (res) await this.bindSkCK(res)
    return !!res
  }

  async bindSkCK(res) {
    const user = new User(this.e)
    await user.saveCredential(res)
    await this.bindCookieToGenshin(res.cookie)
  }

  async bindCookieToGenshin(cookie) {
    if (!cookie) return false
    this.e.ck = cookie
    this.e.msg = "#绑定Cookie"
    this.e.raw_message = cookie
    this.e.isPrivate = true
    await new GenshinUser(this.e).bing()
    return true
  }

  async bindStoken() {
    if (!this.e.isPrivate) {
      await this.reply("请私聊发送")
      return true
    }
    const user = new User(this.e)
    await user.bindStokenFromMessage(this.e.raw_message || this.e.msg)
    return true
  }

  async bindLogin_ticket() {
    if (!this.e.isPrivate) {
      await this.reply("请私聊发送")
      return true
    }
    const raw = this.e.raw_message || this.e.msg
    const user = new User(this.e)
    await user.bindLoginTicket(raw)

    if (/(cookie_token|cookie_token_v2)/.test(raw)) {
      await this.bindCookieToGenshin(raw)
    }
    return true
  }

  async mytoken() {
    if (!this.e.isPrivate) {
      await this.reply("请私聊查看")
      return true
    }
    const user = new User(this.e)
    const ck = user.getStoken(this.e.user_id)
    if (!ck?.stoken) {
      await this.reply("您暂未绑定stoken")
      return true
    }
    let msg = `stuid=${ck.stuid};stoken=${ck.stoken};ltoken=${ck.ltoken};`
    if (ck.mid) msg += `mid=${ck.mid};`
    await this.reply(msg)
    return true
  }

  async delSign() {
    const uid = this.e.runtime?.uid || this.e.user?.uid || ""
    const ok = store.delete(this.e.user_id, uid)
    await this.reply(ok ? "已删除stoken" : "当前没有绑定stoken")
    return true
  }

  async updCookie() {
    const stoken = store.read(this.e.user_id)
    if (!Object.keys(stoken).length) {
      await this.reply("请先绑定stoken\n发送【stoken帮助】查看配置教程")
      return true
    }

    const isGet = this.e.msg.includes("获取")
    if (!this.e.isPrivate && isGet) {
      await this.reply("请私聊发送")
      return true
    }

    const user = new User(this.e)
    const sendMsg = []
    for (const account of this.getUniqueCredentialAccounts(Object.values(stoken))) {
      this.e.region = utils.getServer(account.uid)
      this.e.uid = account.uid
      const res = await user.refreshCookie(account)
      if (!res?.cookie) {
        sendMsg.push(`uid:${account.uids.join(",")},请求异常：${res?.error || "接口返回为空"}`)
        continue
      }
      if (isGet) {
        sendMsg.push(`uid:${account.uids.join(",")}`, res.cookie)
      } else {
        await this.bindCookieToGenshin(res.cookie)
      }
    }

    if (isGet) {
      if (sendMsg.length > 2) await utils.replyMake(this.e, sendMsg, 0)
      else await this.reply(sendMsg.join("\n"))
    }
    return true
  }

  getUniqueCredentialAccounts(accounts) {
    const unique = new Map()
    for (const account of accounts) {
      if (!account?.stuid || !account?.stoken) continue
      const key = [account.stuid, account.stoken, account.mid || ""].join(":")
      if (!unique.has(key)) {
        unique.set(key, {
          ...account,
          uids: account.uid ? [account.uid] : [],
        })
        continue
      }

      const saved = unique.get(key)
      if (account.uid && !saved.uids.includes(account.uid)) saved.uids.push(account.uid)
      for (const field of ["ltoken", "mid", "region", "region_name"]) {
        if (!saved[field] && account[field]) saved[field] = account[field]
      }
      const savedServer = Number(String(saved.uid || "")[0])
      const accountServer = Number(String(account.uid || "")[0])
      if (savedServer > 5 && accountServer > 0 && accountServer <= 5) {
        saved.uid = account.uid
      }
    }
    return [...unique.values()]
  }

  async gclog() {
    const redisKey = `miyoushe-lite:gclog:${this.e.user_id}`
    const redisData = await redis.get(redisKey)
    if (redisData) {
      const time = redisData * 1 - Math.floor(Date.now() / 1000)
      await this.reply(`请求过快,请${time}秒后重试...`)
      return true
    }

    const isGet = /导出|获取/.test(this.e.msg)
    if (!this.e.isPrivate && isGet) {
      await this.reply("请私聊发送")
      return true
    }

    const user = new User(this.e)
    const authkey = await user.getAuthKey()
    if (!authkey) return true

    const url =
      `https://public-operation-hk4e.mihoyo.com/gacha_info/api/getGachaLog?authkey_ver=1&sign_type=2` +
      `&auth_appid=webview_gacha&init_type=301&gacha_id=fecafa7b6560db5f3182222395d88aaa6aaac1bc` +
      `&timestamp=${Math.floor(Date.now() / 1000)}&lang=zh-cn&device_type=mobile&plat_type=ios` +
      `&region=${this.e.region}&authkey=${encodeURIComponent(authkey)}&game_biz=hk4e_cn&gacha_type=301&page=1&size=5&end_id=0`

    this.e.msg = url
    await this.reply("抽卡记录获取中请稍等...")

    if (isGet) {
      await utils.replyMake(this.e, [`uid:${this.e.uid}`, url], 0)
    } else {
      const sendMsg = []
      const reply = this.e.reply
      this.e.reply = msg => {
        sendMsg.push(msg)
        return true
      }
      try {
        const GachaLog = (await import(`file://${process.cwd()}/plugins/genshin/model/gachaLog.js`)).default
        await new GachaLog(this.e).logUrl()
      } finally {
        this.e.reply = reply
      }
      if (sendMsg.length) await utils.replyMake(this.e, sendMsg, 0)
    }

    const time = 5 * 60
    await redis.set(redisKey, Math.floor(Date.now() / 1000) + time, { EX: time })
    return true
  }

  async cookiesDocHelp() {
    await this.reply(
      [
        "【米游社Lite帮助】",
        "【#扫码登录】使用米游社扫码获取并绑定 stoken/ck",
        "【#账号密码登录】私聊按提示发送账号密码",
        "私聊发送【stuid=...;stoken=...;mid=...;ltoken=...;】可手动绑定 stoken",
        "私聊发送包含【login_ticket】的 Cookie 可自动换取 stoken",
        "【#刷新ck】刷新并绑定失效 Cookie；【#获取ck】私聊导出 Cookie",
        "【#更新抽卡记录】生成 authkey 并更新原神抽卡记录；【#获取抽卡记录】私聊导出抽卡链接",
      ].join("\n"),
    )
    return true
  }
}

export async function getRefreshedCookieAndStoken(userId) {
  const account = store.first(userId)
  if (!account?.stuid || !account?.stoken) {
    utils.log("warn", `[米游社Lite] 调用失败：用户 ${userId} 未绑定stoken。`)
    return null
  }

  const user = new User({ user_id: userId, uid: account.uid })
  const res = await user.refreshCookie(account)
  if (!res?.cookie) {
    utils.log("error", `[米游社Lite] 调用失败：刷新cookie_token时出错: ${res?.error || "接口返回为空"}`)
    return null
  }

  utils.log("info", `[米游社Lite] 成功为用户 ${userId} 获取签到数据。`)
  return {
    cookie: res.cookie,
    stuid: res.stuid,
    stoken: res.stoken,
    ltoken: res.ltoken,
    mid: res.mid || "",
  }
}
