import lodash from "lodash"
import moment from "moment"

const REDIS_PREFIX = "miyoushe-lite"

export function getLogger() {
  return globalThis.Bot?.logger || globalThis.logger || console
}

export function log(level, ...args) {
  const target = getLogger()
  const fn = target?.[level] || target?.log || console.log
  return fn.call(target, ...args)
}

export function red(value) {
  const target = getLogger()
  return target?.red ? target.red(value) : value
}

export async function sleepAsync(sleepms) {
  return new Promise(resolve => {
    setTimeout(resolve, sleepms)
  })
}

export async function randomSleepAsync(end) {
  const sleep = 4000 + lodash.random((end || 5) * 1000)
  await sleepAsync(sleep)
}

export function randomString(length, os = false) {
  let randomStr = ""
  const chars = os
    ? "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
    : "abcdefghijklmnopqrstuvwxyz0123456789"
  for (let i = 0; i < length; i++) randomStr += lodash.sample(chars)
  return randomStr
}

export async function redisDel(userId, type = "bbs") {
  return await redis.del(`${REDIS_PREFIX}:${type}:${userId}`)
}

export async function redisGet(userId, type = "bbs") {
  const data = await redis.get(`${REDIS_PREFIX}:${type}:${userId}`)
  return data ? JSON.parse(data) : null
}

export async function redisSet(userId = "all", type = "bbs", data, time = 0) {
  let dayTime = moment(Date.now()).add("days", 1).format("YYYY-MM-DD 00:00:00")
  let expire = (new Date(dayTime).getTime() - new Date().getTime()) / 1000
  if (time !== 0) expire = time
  return await redis.set(`${REDIS_PREFIX}:${type}:${userId}`, JSON.stringify(data), {
    EX: parseInt(expire),
  })
}

export async function getCookieMap(cookie = "") {
  const cookieArray = cookie.replace(/\s*/g, "").split(";")
  const cookieMap = new Map()
  for (const item of cookieArray) {
    const entry = item.replace("=", "~").split("~")
    if (!entry[0]) continue
    cookieMap.set(entry[0], entry[1])
  }
  return cookieMap
}

export function buildCookieV2({ stuid, mid, ltoken, cookieToken }) {
  return [
    ["cookie_token_v2", cookieToken],
    ["account_mid_v2", mid],
    ["account_id_v2", stuid],
    ["ltoken_v2", ltoken],
    ["ltmid_v2", mid],
    ["ltuid_v2", stuid],
    ["account_id", stuid],
    ["ltuid", stuid],
  ]
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${value};`)
    .join("")
}

export function getServer(uid) {
  switch (String(uid)[0]) {
    case "1":
    case "2":
      return "cn_gf01"
    case "5":
      return "cn_qd01"
    case "6":
      return "os_usa"
    case "7":
      return "os_euro"
    case "8":
      return "os_asia"
    case "9":
      return "os_cht"
  }
  return "cn_gf01"
}

export function recallMsg(e, r, times) {
  setTimeout(() => {
    if (e?.group?.recallMsg && r?.message_id) {
      e.group.recallMsg(r.message_id)
    } else if (e?.friend?.recallMsg && r?.message_id) {
      e.friend.recallMsg(r.message_id)
    }
  }, 1000 * times)
}

export async function replyMake(e, msgList, startIndex = 0) {
  const bot = e.bot || Bot
  let nickname = bot.nickname
  if (e.isGroup && bot.getGroupMemberInfo) {
    try {
      const info = await bot.getGroupMemberInfo(e.group_id, bot.uin)
      nickname = info.card || info.nickname
    } catch {}
  }

  let forward = []
  for (const [index, item] of Object.entries(msgList)) {
    if (Number(index) < startIndex) continue
    forward.push({
      message: item,
      nickname,
      user_id: bot.uin,
    })
  }
  if (!forward.length) return false
  forward = e.isGroup
    ? await e.group.makeForwardMsg(forward)
    : await e.friend.makeForwardMsg(forward)
  return await e.reply(forward)
}

export default {
  getLogger,
  log,
  red,
  sleepAsync,
  randomSleepAsync,
  randomString,
  redisDel,
  redisGet,
  redisSet,
  getCookieMap,
  buildCookieV2,
  getServer,
  recallMsg,
  replyMake,
}
