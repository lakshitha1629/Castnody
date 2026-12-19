import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { clock } from './format'

type Props = {
  title: string
  points: { at: string; value: number }[]
  format: (value: number) => string
  /** smallest top of the scale, so an idle chart doesn't magnify noise */
  floor: number
  withDate: boolean
}

const HEIGHT = 150
const TOP = 8
const BOTTOM = 22

export function Chart({ title, points, format, floor, withDate }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  const [active, setActive] = useState<number | null>(null)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  const peak = points.reduce((max, p) => Math.max(max, p.value), 0)
  const top = Math.max(floor, peak * 1.1)
  const last = Math.max(1, points.length - 1)
  const x = (i: number) => (i / last) * width
  const y = (value: number) => TOP + (1 - value / top) * (HEIGHT - TOP - BOTTOM)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join('')
  const base = HEIGHT - BOTTOM
  const shown = active === null ? undefined : points[active]

  function onPointer(e: PointerEvent<SVGSVGElement>) {
    const { left } = e.currentTarget.getBoundingClientRect()
    setActive(Math.min(last, Math.max(0, Math.round(((e.clientX - left) / width) * last))))
  }
  function onKey(e: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!step) return
    e.preventDefault()
    setActive((i) => Math.min(last, Math.max(0, (i ?? last) + step)))
  }

  return (
    <figure className="chart">
      <figcaption>
        <span>{title}</span>
        <span className="chart-value" aria-live="polite">
          {shown ? <><b>{format(shown.value)}</b> at {clock(shown.at, withDate)}</> : <>Peak <b>{format(peak)}</b></>}
        </span>
      </figcaption>
      <div ref={box}>
        <svg
          width={width} height={HEIGHT} role="img" tabIndex={0}
          aria-label={`${title}, peak ${format(peak)}. Use the arrow keys to read values.`}
          onPointerMove={onPointer} onPointerLeave={() => setActive(null)}
          onKeyDown={onKey} onBlur={() => setActive(null)}
        >
          <line className="chart-base" x1={0} x2={width} y1={base} y2={base} />
          {points.length > 1 && <>
            <path className="chart-area" d={`${line}L${width} ${base}L0 ${base}Z`} />
            <path className="chart-line" d={line} />
            <text y={HEIGHT - 5}>{clock(points[0]!.at, withDate)}</text>
            <text x={width} y={HEIGHT - 5} textAnchor="end">Now</text>
          </>}
          {shown && <>
            <line className="chart-cursor" x1={x(active!)} x2={x(active!)} y1={TOP} y2={base} />
            <circle cx={x(active!)} cy={y(shown.value)} r={4} />
          </>}
        </svg>
      </div>
    </figure>
  )
}
