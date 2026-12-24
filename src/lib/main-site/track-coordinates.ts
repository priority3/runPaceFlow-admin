/**
 * 轨迹出库时统一成 WGS-84。
 *
 * Reason: 库里存的是各来源的原始坐标——Keep 是 GCJ-02,Strava 是 WGS-84。主站底图用国际标准坐标,
 * Keep 的不转就画上去会整条偏出去三四百米。只在这里转、不改库里的值:pr-agent 也读同一张表,
 * 它同样是读的时候按来源转,库里改了它会转两次。
 */
import { gcj02ToWgs84 } from '@/lib/gcj02'

/** 给出 GCJ-02 坐标的数据源。 */
const GCJ02_SOURCES = new Set(['keep'])

/** 小数点后 7 位约 1 厘米:每秒一个点的轨迹还要用来累加距离,舍得太粗会攒出误差。 */
const round = (value: number) => Math.round(value * 1e7) / 1e7

function toWgs84(lat: number, lng: number): [number, number] {
  const point = gcj02ToWgs84({ lat, lng })
  return [round(point.lat), round(point.lng)]
}

/** 预计算的降采样路线,JSON 里是 [[lat, lng], ...]。解析失败会抛,由调用方决定跳过。 */
export function parseTrack(raw: string, source: string): [number, number][] {
  const points = JSON.parse(raw) as [number, number][]
  return GCJ02_SOURCES.has(source) ? points.map(([lat, lng]) => toWgs84(lat, lng)) : points
}

/** 同上,但进出都是 JSON 字符串;坏数据原样返回,不让整条活动因此取不出来。 */
export function trackJsonToWgs84(raw: string, source: string): string {
  if (!GCJ02_SOURCES.has(source)) return raw
  try {
    return JSON.stringify(parseTrack(raw, source))
  } catch {
    return raw
  }
}

/** 只换每个轨迹点的经纬度,时间、海拔、心率原样保留。 */
export function gpxToWgs84(gpx: string, source: string): string {
  if (!GCJ02_SOURCES.has(source)) return gpx
  // Keep 的 GPX 由本仓库的适配器生成(adapters/keep.ts),属性固定是先 lat 后 lon
  return gpx.replace(/<trkpt lat="([^"]+)" lon="([^"]+)"/g, (original, rawLat: string, rawLng: string) => {
    const [lat, lng] = toWgs84(Number(rawLat), Number(rawLng))
    return Number.isFinite(lat) && Number.isFinite(lng) ? `<trkpt lat="${lat}" lon="${lng}"` : original
  })
}
