import utils from "./utils.js"
import md5 from "md5"
import lodash from "lodash"
import fetch from "node-fetch"
import crypto from "node:crypto"
import mys from "./mysTool.js"

const _path = process.cwd()
const DEVICE_ID = utils.randomString(32).toUpperCase()
const DEVICE_NAME = utils.randomString(lodash.random(1, 10))
const LIFECYCLE_ID = crypto.randomBytes(5).toString("hex")
let HttpsProxyAgent = ""

export default class MiyousheApi {
  constructor(e = {}) {
    this.e = e
    this.cookie = e.cookie
    this.cookies = e.cookies || ""
    this.userId = String(e.user_id || "")
    this.isOs = false
    if (this.e?.uid) this.isOs = this.e.uid[0] * 1 > 5
    this.apiMap = {
      apiWeb: this.isOs ? mys.os_web_api : mys.web_api,
      saltweb: mys.saltWeb,
      saltSign: mys.salt,
    }
  }

  getBody(name) {
    for (const item in mys.boards) {
      if (mys.boards[item].name === name) return mys.boards[item]
    }
    return false
  }

  async getData(type, data = {}) {
    const gameBody = this.getBody(data.name)
    const api = this.getUrl(type, gameBody, data)
    if (!api?.url) return false
    let { url, headers, body } = api

    if (data.headers) {
      headers = { ...headers, ...data.headers }
      delete data.headers
    }

    const param = {
      headers,
      agent: await this.getAgent(),
      timeout: 10000,
      method: body ? "post" : "get",
    }
    if (body) param.body = body
    if (data.method) param.method = data.method

    let response = {}
    try {
      response = await fetch(url, param)
    } catch (error) {
      utils.log("error", error.toString())
      return false
    }
    if (!response.ok) {
      utils.log("error", `[米游社Lite][${type}][${this.e.uid || ""}] ${response.status} ${response.statusText}`)
      return false
    }

    let res = await response.text()
    res = res.startsWith("(") ? JSON.parse(res.replace(/\(|\)/g, "")) : JSON.parse(res)
    if (!res) {
      utils.log("mark", "米游社接口没有返回")
      return false
    }
    if (res.retcode !== 0) {
      utils.log("debug", `[米游社接口][请求参数] ${url} ${JSON.stringify(param)}`)
    }
    res.api = type
    if (type === "loginByPassword") {
      res.aigis_data = JSON.parse(response.headers.get("x-rpc-aigis"))
    }
    return res
  }

  getUrl(type, board, data = {}) {
    const urlMap = {
      userGameInfo: {
        url: `${this.apiMap.apiWeb}/binding/api/getUserGameRolesByCookie`,
        query: `game_biz=${this.isOs ? board?.osbiz : board?.biz}`,
        types: "sign",
      },
      bbsGetCookie: {
        url: `${this.apiMap.apiWeb}/auth/api/getCookieAccountInfoBySToken`,
        query: `game_biz=hk4e_cn&${data.cookies}`,
        types: "",
      },
      bbsStoken: {
        url: `${this.apiMap.apiWeb}/auth/api/getMultiTokenByLoginTicket`,
        query: `login_ticket=${data.loginTicket}&token_types=3&uid=${data.loginUid}`,
        types: "stoken",
      },
      authKey: {
        url: `${this.apiMap.apiWeb}/binding/api/genAuthKey`,
        body: {
          auth_appid: data.auth_appid ?? "webview_gacha",
          game_biz: this.isOs ? "hk4e_global" : "hk4e_cn",
          game_uid: this.e.uid * 1,
          region: this.e.region,
        },
        types: "authKey",
      },
      getLtoken: {
        url: `${mys.pass_api}/account/auth/api/getLTokenBySToken`,
        query: `${data?.cookies?.replace(/;/g, "&")}`,
      },
      exchange: {
        url: `${mys.pass_api}/account/ma-cn-session/app/exchange`,
        body: {
          dst_token_type: data.dstTokenType,
          src_token: {
            token: data.token,
            token_type: 1,
          },
          mid: data.mid,
        },
        types: "exchange",
      },
      microggVl: {
        url: "https://challenge.minigg.cn/manual/",
        query: `callback=${data.challenge}`,
      },
      loginByPassword: {
        url: `${mys.pass_api}/account/ma-cn-passport/app/loginByPassword`,
        body: {
          account: this.encryptData(data.account),
          password: this.encryptData(data.password),
        },
        types: "pass",
      },
      qrCodeLogin: {
        url: `${mys.pass_api}/account/ma-cn-passport/app/createQRLogin`,
        body: {},
        types: "pass",
      },
      qrCodeQuery: {
        url: `${mys.pass_api}/account/ma-cn-passport/app/queryQRLoginStatus`,
        body: {
          ticket: data.ticket,
        },
        types: "pass",
      },
      getTokenByGameToken: {
        url: `${mys.pass_api}/account/ma-cn-session/app/getTokenByGameToken`,
        body: {
          account_id: data.uid * 1,
          game_token: data.token,
        },
        types: "pass",
      },
      getCookieAccountInfoByGameToken: {
        url: `${mys.web_api}/auth/api/getCookieAccountInfoByGameToken`,
        query: `account_id=${data.uid}&game_token=${data.token}`,
      },
    }
    if (!urlMap[type]) return false

    let { url, query = "", body = "", types = "", sign = "" } = urlMap[type]
    if (query) url += `?${query}`
    if (body) body = JSON.stringify(body)
    const headers = this.getHeaders(board, types, sign, body, query)
    return { url, headers, body }
  }

  getHeaders(board, type = "bbs", sign, body = {}, query = "") {
    let header = {}
    switch (type) {
      case "sign":
        header = {
          "accept-language": "zh-CN,zh;q=0.9,ja-JP;q=0.8,ja;q=0.7,en-US;q=0.6,en;q=0.5",
          "x-rpc-device_id": DEVICE_ID,
          "User-Agent": `Mozilla/5.0 (iPhone; CPU iPhone OS 14_0_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) miHoYoBBS/${mys.APP_VERSION}`,
          Referer: board?.getReferer?.(),
          Host: "api-takumi.mihoyo.com",
          "x-rpc-channel": "appstore",
          "x-rpc-app_version": mys.APP_VERSION,
          "x-requested-with": "com.mihoyo.hyperion",
          "x-rpc-client_type": "5",
          "Content-Type": "application/json;charset=UTF-8",
          DS: this.getDs(),
          Cookie: this.cookie,
        }
        if (board.key === "genshin") header["x-rpc-signgame"] = "hk4e"
        if (this.isOs) {
          header = {
            app_version: "2.9.0",
            User_Agent:
              "Mozilla/5.0 (Linux; Android 9.0; SAMSUNG SM-F900U Build/PPR1.180610.011) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/99.0.4844.73 Mobile Safari/537.36 miHoYoBBSOversea/2.9.0",
            client_type: "2",
            "x-rpc-app_version": "2.9.0",
            Origin: "https://webstatic-sea.hoyolab.com",
            X_Requested_With: "com.mihoyo.hoyolab",
            Referer: "https://webstatic-sea.hoyolab.com",
            DS: this.getDs(),
            Cookie: this.cookie,
          }
        }
        break
      case "stoken":
        header = {
          "x-rpc-device_id": "zxcvbnmasadfghjk123456",
          "Content-Type": "application/json;charset=UTF-8",
          "x-rpc-client_type": "",
          "x-rpc-app_version": "",
          DS: "",
          "User-Agent":
            "Mozilla/5.0 (iPhone; CPU iPhone OS 14_0_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) miHoYoBBS/%s",
          Referer: "cors",
          "Accept-Encoding": "gzip, deflate, br",
          "x-rpc-channel": "appstore",
        }
        break
      case "authKey":
        header = {
          "x-rpc-app_version": mys.APP_VERSION,
          "User-Agent": "okhttp/4.8.0",
          "x-rpc-client_type": "5",
          Referer: "https://app.mihoyo.com",
          Origin: "https://webstatic.mihoyo.com",
          Cookie: this.cookies,
          DS: this.getDs(this.isOs ? mys.osSalt : mys.saltWeb),
          "x-rpc-sys_version": "12",
          "x-rpc-channel": "mihoyo",
          "x-rpc-device_id": DEVICE_ID,
          "x-rpc-device_name": DEVICE_NAME,
          "x-rpc-device_model": "Mi 10",
          Host: "api-takumi.mihoyo.com",
        }
        if (this.isOs) {
          header = {
            ...header,
            "x-rpc-app_version": "2.18.1",
            app_version: "2.18.1",
            client_type: "2",
            "x-rpc-client_type": "2",
            Origin: "https://app.hoyolab.com",
            X_Requested_With: "com.mihoyo.hoyolab",
            Referer: "https://app.hoyolab.com",
            Host: "api-os-takumi.mihoyo.com",
            "x-rpc-channel": "hoyolab",
          }
        }
        break
      case "exchange":
        header = {
          "content-type": "application/json",
          DS: this.getDs2("", body, mys.passSalt),
          "User-Agent": "okhttp/4.9.3",
          "x-rpc-app_version": mys.mhyVersion,
          "x-rpc-client_type": "2",
          "x-rpc-app_id": "bll8iq97cem8",
          "x-rpc-device_id": DEVICE_ID,
          "x-rpc-device_name": DEVICE_NAME,
          "x-rpc-device_model": utils.randomString(16),
          "x-rpc-game_biz": "bbs_cn",
          "x-rpc-sdk_version": mys.passVersion,
          "x-rpc-account_version": mys.passVersion,
          "x-rpc-lifecycle_id": LIFECYCLE_ID,
        }
        break
      case "pass":
        header = {
          "x-rpc-device_id": DEVICE_ID,
          "x-rpc-app_id": "bll8iq97cem8",
          "x-rpc-device_name": DEVICE_NAME,
          "x-rpc-device_fp": "38d7ee0e96649",
          "x-rpc-device_model": utils.randomString(16),
          "x-rpc-app_version": mys.APP_VERSION,
          "x-rpc-game_biz": "bbs_cn",
          "x-rpc-sys_version": "11",
          "x-rpc-aigis": "",
          "Content-Type": "application/json;",
          "x-rpc-client_type": "2",
          DS: this.getDs2("", body, mys.passSalt),
          "x-rpc-sdk_version": "1.3.1.2",
          "User-Agent": "okhttp/4.8.0",
          Connection: "Keep-Alive",
          "Accept-Encoding": "gzip, deflate, br",
          "x-rpc-channel": "appstore",
          Cookie: this.cookies || "",
        }
        break
      default:
        header = {}
        break
    }
    return header
  }

  encryptData(data) {
    if (!data) return ""
    return crypto
      .publicEncrypt(
        {
          key: mys.publicKey,
          padding: crypto.constants.RSA_PKCS1_PADDING,
        },
        Buffer.from(data),
      )
      .toString("base64")
  }

  getDs2(q = "", b, salt) {
    const i = Math.floor(Date.now() / 1000)
    const r = lodash.random(100001, 200000)
    const add = `&b=${b}&q=${q}`
    const c = md5(`salt=${salt}&t=${i}&r=${r}${add}`)
    return `${i},${r},${c}`
  }

  getDs(salt = mys.saltWeb) {
    const randomStr = utils.randomString(6)
    const timestamp = Math.floor(Date.now() / 1000)
    const sign = md5(`salt=${salt}&t=${timestamp}&r=${randomStr}`)
    return `${timestamp},${randomStr},${sign}`
  }

  async getAgent() {
    try {
      const cfg = await import(`file://${_path}/lib/config/config.js`)
      const proxyAddress = cfg.default.bot.proxyAddress
      if (!proxyAddress || proxyAddress === "http://0.0.0.0:0") return null
      if (!this.isOs) return null

      if (HttpsProxyAgent === "") {
        HttpsProxyAgent = await import("https-proxy-agent").catch(err => utils.log("error", err))
        HttpsProxyAgent = HttpsProxyAgent ? HttpsProxyAgent.default : undefined
      }
      if (HttpsProxyAgent) return new HttpsProxyAgent(proxyAddress)
    } catch {}
    return null
  }
}
