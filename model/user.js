import MiyousheApi from "./miyousheApi.js"
import store from "./stokenStore.js"
import utils from "./utils.js"

const QUERY_GAMES = ["崩坏星穹铁道", "原神"]

export default class User {
  constructor(e = {}) {
    this.e = e
  }

  async getData(type, data = {}, isck = true) {
    this.miHoYoApi = new MiyousheApi(this.e)
    return await this.miHoYoApi.getData(type, data)
  }

  getStoken(userId = this.e.user_id) {
    const uid = this.e.uid || this.e.runtime?.uid || this.e.user?.uid
    const data = store.read(userId)
    return data[uid] || Object.values(data)[0] || {}
  }

  getAccount(uid = "") {
    const data = store.read(this.e.user_id)
    uid = uid || this.e.uid || this.e.runtime?.user?.getUid?.("gs") || this.e.runtime?.uid || this.e.user?.uid
    return data[uid] || Object.values(data).find(item => String(item.uid) === String(uid)) || Object.values(data)[0]
  }

  getStokenCookie(account) {
    if (!account) return ""
    return [`stuid=${account.stuid}`, `stoken=${account.stoken}`, account.mid ? `mid=${account.mid}` : ""]
      .filter(Boolean)
      .join(";") + ";"
  }

  async getAuthKey(data = { auth_appid: "webview_gacha" }) {
    const account = this.getAccount()
    if (!account?.uid || !account?.stuid || !account?.stoken) {
      await this.e.reply("请先绑定stoken")
      return false
    }

    this.e.uid = account.uid
    this.e.region = utils.getServer(account.uid)
    this.e.cookies = this.getStokenCookie(account)

    const authkeyrow = await this.getData("authKey", data, false)
    if (!authkeyrow?.data) {
      await this.e.reply(
        `uid:${this.e.uid},authkey获取失败：` +
          (authkeyrow?.message?.includes("登录失效") ? "请重新绑定stoken" : authkeyrow?.message || "接口返回为空"),
      )
      return false
    }
    return authkeyrow.data.authkey
  }

  async saveCredential(credential, options = {}) {
    const stuid = credential.stuid
    const stoken = credential.stoken
    let ltoken = credential.ltoken
    const mid = credential.mid
    let cookieToken = credential.cookieToken

    if (!stuid || !stoken) {
      await this.e.reply("绑定Stoken失败，stuid/stoken 信息不完整")
      return false
    }

    if (!ltoken) {
      const stokenCookie = [`stuid=${stuid}`, `stoken=${stoken}`, mid ? `mid=${mid}` : ""]
        .filter(Boolean)
        .join(";") + ";"
      const ltokenRes = await this.getData("getLtoken", { cookies: stokenCookie }, false)
      ltoken = ltokenRes?.data?.ltoken || ltokenRes?.data?.token?.token
    }

    if (!cookieToken) {
      let cookies = `uid=${stuid}&stoken=${stoken}`
      if (mid) cookies += `&mid=${mid}`
      const ck = await this.getData("bbsGetCookie", { cookies }, false)
      cookieToken = ck?.data?.cookie_token
      if (!cookieToken && options.retryPost) {
        const retry = await this.getData("bbsGetCookie", { cookies, method: "post" }, false)
        cookieToken = retry?.data?.cookie_token
      }
    }

    if (!ltoken || !cookieToken) {
      await this.e.reply("绑定Stoken失败，未能换取 ltoken 或 cookie_token")
      return false
    }

    const cookie = `ltoken=${ltoken};ltuid=${stuid};cookie_token=${cookieToken};account_id=${stuid};`
    this.e.cookie = cookie
    this.e.cookies = [`stuid=${stuid}`, `stoken=${stoken}`, mid ? `mid=${mid}` : ""]
      .filter(Boolean)
      .join(";") + ";"

    const accounts = []
    for (const name of QUERY_GAMES) {
      const board = new MiyousheApi(this.e).getBody(name)
      if (!board) continue
      const res = await this.getData("userGameInfo", board, false)
      if (res?.retcode !== 0 || !res?.data?.list?.length) continue
      for (const item of res.data.list) {
        accounts.push({
          stuid,
          stoken,
          ltoken,
          mid,
          uid: item.game_uid,
          userId: this.e.user_id,
          is_sign: true,
          region_name: item.region_name,
          region: item.region,
        })
      }
    }

    if (!accounts.length) {
      const uid = this.e.uid || stuid
      accounts.push({
        stuid,
        stoken,
        ltoken,
        mid,
        uid,
        userId: this.e.user_id,
        is_sign: true,
      })
    }

    store.saveAccounts(this.e.user_id, accounts)
    if (options.silent) return { accounts, cookie, stuid, stoken, ltoken, mid }

    const uids = accounts.map(item => (item.region_name ? `${item.region_name}:${item.uid}` : item.uid))
    let msg = `${uids.join("\n")}\nstoken绑定成功您可通过下列指令进行操作:`
    msg += "\n【#刷新ck】刷新失效cookie"
    msg += "\n【#获取ck】导出刷新后的cookie"
    msg += "\n【#我的stoken】查看绑定信息"
    msg += "\n【#删除stoken】删除绑定信息"
    await this.e.reply(msg)
    return { accounts, cookie, stuid, stoken, ltoken, mid }
  }

  async bindStokenFromMessage(rawMessage) {
    const sk = await utils.getCookieMap(rawMessage.replace(/'|"/g, ""))
    const stuid = sk.get("stuid") || sk.get("uid") || sk.get("ltuid")
    const stoken = sk.get("stoken")
    if (!stuid || !stoken) {
      await this.e.reply("绑定Stoken失败，缺少 stuid/stoken")
      return false
    }

    return await this.saveCredential(
      {
        stuid,
        stoken,
        ltoken: sk.get("ltoken"),
        mid: sk.get("mid"),
      },
      { retryPost: true },
    )
  }

  async bindLoginTicket(rawMessage) {
    const ckMap = await utils.getCookieMap(rawMessage.replace(/'|"/g, ""))
    const loginUid = ckMap.get("login_uid") || ckMap.get("ltuid") || ckMap.get("account_id")
    const loginTicket = ckMap.get("login_ticket")
    if (!loginUid || !loginTicket) return false

    const res = await this.getData(
      "bbsStoken",
      {
        loginUid,
        loginTicket,
      },
      false,
    )
    if (res?.retcode !== 0 || !res?.data?.list?.length) {
      await this.e.reply(`绑定Stoken失败：${res?.message || "接口返回为空"}`)
      return true
    }

    const stoken = res.data.list.find(item => item.name === "stoken")?.token || res.data.list[0]?.token
    const ltoken = res.data.list.find(item => item.name === "ltoken")?.token || res.data.list[1]?.token
    const mid = ckMap.get("mid")
    await this.saveCredential({ stuid: loginUid, stoken, ltoken, mid }, { retryPost: true })
    return true
  }

  async refreshCookie(account) {
    if (!account?.stuid || !account?.stoken) return false
    if (!account.ltoken) {
      const stokenCookie = [
        `stuid=${account.stuid}`,
        `stoken=${account.stoken}`,
        account.mid ? `mid=${account.mid}` : "",
      ]
        .filter(Boolean)
        .join(";") + ";"
      const ltokenRes = await this.getData("getLtoken", { cookies: stokenCookie }, false)
      account.ltoken = ltokenRes?.data?.ltoken || ltokenRes?.data?.token?.token
    }
    let cookies = `uid=${account.stuid}&stoken=${account.stoken}`
    if (account.mid) cookies += `&mid=${account.mid}`
    const data = { cookies }
    if (String(account.uid)[0] > 5) data.method = "post"
    const res = await this.getData("bbsGetCookie", data, false)
    if (!res?.data?.cookie_token) return { error: res?.message || "接口返回为空" }

    return {
      cookie: `ltoken=${account.ltoken};ltuid=${account.stuid};cookie_token=${res.data.cookie_token};account_id=${account.stuid};`,
      stuid: account.stuid,
      stoken: account.stoken,
      ltoken: account.ltoken,
      mid: account.mid || "",
      uid: account.uid,
    }
  }
}
