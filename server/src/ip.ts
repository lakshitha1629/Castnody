import { BlockList, isIP } from 'node:net'

function parse(entry: string): { address: string; prefix: number; family: 'ipv4' | 'ipv6' } | null {
  const [address = '', prefix, extra] = entry.split('/')
  const version = isIP(address)
  if (!version || extra !== undefined) return null
  const max = version === 4 ? 32 : 128
  if (prefix !== undefined && (!/^\d{1,3}$/.test(prefix) || Number(prefix) > max)) return null
  return { address, prefix: prefix === undefined ? max : Number(prefix), family: version === 4 ? 'ipv4' : 'ipv6' }
}

export const isIpOrRange = (entry: string) => parse(entry) !== null

export function ipAllowed(ip: string, allowed: string[]): boolean {
  if (allowed.length === 0) return true
  const address = ip.replace(/^::ffff:/, '')
  const list = new BlockList()
  for (const entry of allowed) {
    const range = parse(entry)
    if (range) list.addSubnet(range.address, range.prefix, range.family)
  }
  return list.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4')
}
