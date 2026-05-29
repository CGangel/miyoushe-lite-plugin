if (globalThis.Bot && !globalThis.Bot.logger && globalThis.logger) {
  globalThis.Bot.logger = globalThis.logger
}

export { miyousheLite } from "./apps/miyousheLite.js"
export { getRefreshedCookieAndStoken } from "./apps/miyousheLite.js"
