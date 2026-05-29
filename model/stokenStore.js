import fs from "node:fs"
import YAML from "yaml"
import lodash from "lodash"

const DATA_DIR = "./plugins/miyoushe-lite-plugin/data/yaml"

class StokenStore {
  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true })
  }

  file(userId) {
    return `${DATA_DIR}/${userId}.yaml`
  }

  read(userId) {
    try {
      const data = YAML.parse(fs.readFileSync(this.file(userId), "utf8")) || {}
      if (data.uid) {
        data.userId = userId
        return { [data.uid]: data }
      }
      return data
    } catch {
      return {}
    }
  }

  write(userId, data) {
    const file = this.file(userId)
    if (lodash.isEmpty(data)) {
      if (fs.existsSync(file)) fs.unlinkSync(file)
      return
    }
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(file, YAML.stringify(data), "utf8")
  }

  saveAccounts(userId, accounts) {
    const data = this.read(userId)
    for (const account of accounts) {
      if (!account?.uid) continue
      data[account.uid] = account
    }
    this.write(userId, data)
    return data
  }

  delete(userId, uid = "") {
    const data = this.read(userId)
    if (lodash.isEmpty(data)) return false

    if (!uid || !data[uid]) {
      this.write(userId, {})
      return true
    }

    const stoken = data[uid]?.stoken
    for (const key of Object.keys(data)) {
      if (!stoken || data[key]?.stoken === stoken) delete data[key]
    }
    this.write(userId, data)
    return true
  }

  first(userId) {
    const data = this.read(userId)
    return Object.values(data)[0] || null
  }
}

export default new StokenStore()
