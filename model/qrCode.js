import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const QR_LIB_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../resources/qrCode/js/jquery.qrcode.min.js",
)

let jquery = null

function createNode(tag) {
  return {
    tag,
    style: {},
    children: [],
    css(key, value) {
      if (typeof key === "object") Object.assign(this.style, key)
      else this.style[key] = value
      return this
    },
  }
}

function createJQuery() {
  const jq = arg => {
    if (arg?.node) return arg
    const node =
      typeof arg === "string"
        ? createNode(arg.match(/^<([a-zA-Z0-9]+)/)?.[1] || "div")
        : arg || createNode("div")
    const obj = {
      node,
      each(fn) {
        fn.call(node, 0, node)
        return obj
      },
      css(...args) {
        node.css(...args)
        return obj
      },
      append(...items) {
        for (const item of items) node.children.push(item?.node || item)
        return obj
      },
      appendTo(target) {
        const parent = target?.node || target
        parent.children.push(node)
        return obj
      },
    }
    Object.setPrototypeOf(obj, jq.fn)
    return obj
  }
  jq.fn = {}
  jq.extend = (...args) => Object.assign({}, ...args)
  return jq
}

function getJQuery() {
  if (!jquery) {
    const source = fs.readFileSync(QR_LIB_FILE, "utf8")
    jquery = createJQuery()
    new Function("jQuery", source)(jquery)
  }
  return jquery
}

export function buildQrMatrix(text, correctLevel = 2) {
  if (!text) return []
  const $ = getJQuery()
  const root = createNode("div")
  $(root).qrcode({
    render: "table",
    width: 500,
    height: 500,
    typeNumber: -1,
    correctLevel,
    text,
  })
  const table = root.children[0]
  if (!table) return []
  return table.children.map(row =>
    row.children.map(cell => cell.style["background-color"] === "#000000"),
  )
}

export function buildQrSvg(text, { width = 500, quiet = 6, correctLevel = 2 } = {}) {
  const matrix = buildQrMatrix(text, correctLevel)
  if (!matrix.length) return ""
  const size = matrix.length
  const total = size + quiet * 2
  const modulePixel = Math.max(1, Math.floor(width / total))
  const pixelSize = total * modulePixel
  const segments = []
  for (let row = 0; row < size; row++) {
    let col = 0
    while (col < size) {
      if (!matrix[row][col]) {
        col++
        continue
      }
      let run = 1
      while (col + run < size && matrix[row][col + run]) run++
      segments.push(`M${col + quiet} ${row + quiet}h${run}v1h-${run}z`)
      col += run
    }
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${pixelSize}" height="${pixelSize}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges">`,
    `<rect width="${total}" height="${total}" fill="#ffffff"/>`,
    `<path d="${segments.join("")}" fill="#000000"/>`,
    `</svg>`,
  ].join("")
}
