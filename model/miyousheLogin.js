import User from "./user.js"
import utils from "./utils.js"

export const QR_VISIBLE_SECONDS = 30

const QR_LOCK_TYPE = "GetQrCode"
const QR_LOCK_SECONDS = QR_VISIBLE_SECONDS + 2
const QR_CONFIRM_SECONDS = 60 * 5
const QR_POLL_INTERVAL = 5000
const QR_PROCESS_ID = `${process.pid}:${Date.now()}`

export default class MiyousheLogin {
  constructor(e) {
    this.e = e
    this.user = new User(e)
    this.sendMsgUser = "免责声明:您将通过扫码完成获取米游社sk以及ck。\n请使用米游社扫描二维码登录。"
    this.sendMsgUserPassLogin = "免责声明:您将通过密码完成获取米游社sk以及ck。"
  }

  async qrCodeLogin() {
    const redisData = await utils.redisGet(this.e.user_id, QR_LOCK_TYPE)
    if (this.isActiveLock(redisData)) {
      const msg = redisData.scanned
        ? "二维码已扫描，请在米游社内确认登录"
        : "前置二维码未扫描，请勿重复触发指令"
      await this.e.reply([segment.at(this.e.user_id), msg])
      return false
    }
    if (redisData) {
      await utils.redisDel(this.e.user_id, QR_LOCK_TYPE)
    }
    await this.e.reply(this.sendMsgUser)
    const res = await this.user.getData("qrCodeLogin", {}, false)
    if (!res?.data?.url) return false
    res.data.ticket = res?.data?.ticket || res?.data?.url?.split("ticket=")[1]
    if (!res.data.ticket) return false
    await this.saveLock(res.data.ticket, false, QR_LOCK_SECONDS)
    return res
  }

  async getQrCode(ticket) {
    if (!ticket) return false
    let res
    for (let n = 1; n < 60; n++) {
      await utils.sleepAsync(QR_POLL_INTERVAL)
      const redisData = await utils.redisGet(this.e.user_id, QR_LOCK_TYPE)
      if (!this.isCurrentLock(redisData, ticket)) return false

      res = await this.user.getData("qrCodeQuery", { ticket }, false)
      if (res?.retcode && res.retcode !== 0) {
        await utils.redisDel(this.e.user_id, QR_LOCK_TYPE)
        await this.e.reply(res?.message || "二维码已过期", true)
        return false
      }
      const status = res?.data?.status || res?.data?.stat
      if (status === "Scanned" && !redisData?.scanned) {
        utils.log("mark", JSON.stringify(res))
        await this.e.reply("二维码已扫描，请确认登录", true)
        await this.saveLock(ticket, true, QR_CONFIRM_SECONDS)
      }
      if (status === "Confirmed") {
        utils.log("mark", JSON.stringify(res))
        break
      }
    }
    await utils.redisDel(this.e.user_id, QR_LOCK_TYPE)
    if ((res?.data?.status || res?.data?.stat) !== "Confirmed") {
      await this.e.reply("验证超时", true)
      return false
    }

    const tokenData = this.pickToken(res.data?.tokens, ["stoken_v2", "stoken"])
    const stoken = tokenData?.token
    const stuid = res.data?.user_info?.aid || res.data?.user_info?.uid || res.data?.user_info?.account_id
    const mid = res.data?.user_info?.mid
    if (!stoken || !stuid || !mid) {
      await this.e.reply("扫码登录返回信息不完整，未能获取 stoken/mid", true)
      return false
    }

    const ltoken =
      (await this.exchangeToken(stoken, mid, 2)) ||
      this.pickToken(res.data?.tokens, ["ltoken_v2", "ltoken"])?.token
    const cookieToken = await this.exchangeToken(stoken, mid, 4)
    if (!ltoken || !cookieToken) {
      await this.e.reply("获取ck失败：未能通过 exchange 换取 ltoken 或 cookie_token", true)
      return false
    }

    return {
      cookie: utils.buildCookieV2({ stuid, mid, ltoken, cookieToken }),
      cookieToken,
      stuid,
      stoken,
      ltoken,
      mid,
      stokenText: `stoken=${stoken};stuid=${stuid};ltoken=${ltoken};${mid ? `mid=${mid};` : ""}`,
    }
  }

  async exchangeToken(stoken, mid, dstTokenType) {
    if (!stoken || !mid) return ""
    const res = await this.user.getData("exchange", { token: stoken, mid, dstTokenType }, false)
    return res?.data?.token?.token || ""
  }

  pickToken(tokens = [], names = []) {
    if (!Array.isArray(tokens)) return false
    for (const name of names) {
      const token = tokens.find(item => item?.name === name)
      if (token?.token) return token
    }
    return tokens.find(item => item?.token)
  }

  isActiveLock(lock) {
    if (!lock?.ticket || lock.owner !== QR_PROCESS_ID) return false
    return !lock.expiresAt || lock.expiresAt > Date.now()
  }

  isCurrentLock(lock, ticket) {
    return lock?.ticket === ticket && lock.owner === QR_PROCESS_ID
  }

  async saveLock(ticket, scanned, ttl) {
    await utils.redisSet(
      this.e.user_id,
      QR_LOCK_TYPE,
      {
        ticket,
        scanned,
        owner: QR_PROCESS_ID,
        createdAt: Date.now(),
        expiresAt: Date.now() + ttl * 1000,
      },
      ttl,
    )
  }

  async userPassMsg() {
    await this.e.reply(this.sendMsgUserPassLogin)
    await this.e.reply("请将账号密码用逗号隔开私聊发送以完成绑定\n例：账号xxx@qq.com,密码xxxxx")
  }

  async userPassLogin() {
    const msg = this.e.msg
      .replace(/账号|密码|：|:/g, "")
      .replace(/,|，/, ",")
      .split(",")
      .map(item => item.trim())
    if (msg.length !== 2 || !msg[0] || !msg[1]) return false

    const body = {
      account: msg[0],
      password: msg[1],
    }
    let res = await this.user.getData("loginByPassword", body, "")
    utils.log("mark", `[米哈游登录] ${JSON.stringify(res)}`)
    if (res.retcode === -3101) {
      utils.log("mark", "[米哈游登录] 正在验证")
      this.aigis_captcha_data = JSON.parse(res.aigis_data.data)
      const vlData = await this.crackGeetest()
      if (vlData?.data?.geetest_seccode) {
        utils.log("mark", "[米哈游登录] 验证成功")
      } else {
        utils.log("error", "[米哈游登录] 验证失败")
        await this.e.reply("接口效验失败，请重新尝试~")
        return false
      }
      const validate = vlData.data.geetest_seccode.replace("|jordan", "")
      const aigis =
        res.aigis_data.session_id +
        ";" +
        Buffer.from(
          JSON.stringify({
            geetest_challenge: vlData.data.geetest_challenge,
            geetest_seccode: `${validate}|jordan`,
            geetest_validate: validate,
          }),
        ).toString("base64")
      body.headers = {
        "x-rpc-aigis": aigis,
      }
      res = await this.user.getData("loginByPassword", body, false)
      utils.log("mark", `[米哈游登录] ${JSON.stringify(res)}`)
    }

    if (res.retcode !== 0) {
      await this.e.reply(`错误：${JSON.stringify(res)}`, true)
      return false
    }

    const stoken = res.data.token.token
    const stuid = res.data.user_info.aid || res.data.user_info.uid || res.data.user_info.account_id
    const mid = res.data.user_info.mid
    const cookies = `stoken=${stoken}&mid=${mid}`
    let ltoken = await this.exchangeToken(stoken, mid, 2)
    let cookieToken = await this.exchangeToken(stoken, mid, 4)
    if (!ltoken || !cookieToken) {
      const legacyLtoken = await this.user.getData("getLtoken", { cookies }, false)
      const legacyCookie = await this.user.getData("bbsGetCookie", { cookies }, false)
      ltoken = ltoken || legacyLtoken?.data?.ltoken || legacyLtoken?.data?.token?.token
      cookieToken = cookieToken || legacyCookie?.data?.cookie_token
      utils.log("mark", `[米哈游登录] legacy 换取结果 ${JSON.stringify({ legacyLtoken, legacyCookie })}`)
    }
    if (!ltoken || !cookieToken) {
      await this.e.reply("获取ck失败：未能换取 ltoken 或 cookie_token", true)
      return false
    }
    return {
      cookie: utils.buildCookieV2({ stuid, mid, ltoken, cookieToken }),
      cookieToken,
      stuid,
      stoken,
      ltoken,
      mid,
      stokenText: `stoken=${stoken};mid=${mid};stuid=${stuid};ltoken=${ltoken};`,
    }
  }

  async crackGeetest() {
    await this.e.reply(
      `请完成验证：https://challenge.minigg.cn/manual/index.html?gt=${this.aigis_captcha_data.gt}&challenge=${this.aigis_captcha_data.challenge}`,
      true,
    )
    for (let n = 1; n < 60; n++) {
      await utils.sleepAsync(5000)
      try {
        const res = await this.user.getData("microggVl", this.aigis_captcha_data, false)
        if (res?.data?.geetest_seccode) return res
      } catch (err) {
        utils.log("error", `[米哈游登录] 错误：${utils.red(err)}`)
      }
    }
    await this.e.reply("验证超时", true)
    return false
  }
}
