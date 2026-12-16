import React from 'react'
import { scene, themes, type Theme } from './scene'
import type { Slide } from './domain'
export function Canvas({
  slide,
  page,
  total,
  audience,
  theme = 'paper',
}: {
  slide: Slide
  page: number
  total: number
  audience: string
  theme?: Theme
}) {
  return (
    <div
      className="canvas"
      style={{ background: themes[theme].paper, color: themes[theme].ink }}
      role="img"
      aria-label={slide.title + '，第 ' + page + ' 页'}
    >
      {scene(slide, page, total, audience, theme).map((e, i) => {
        const style: React.CSSProperties = {
          left: e.x / 12.8 + '%',
          top: e.y / 7.2 + '%',
          width: e.w / 12.8 + '%',
          height: e.h / 7.2 + '%',
        }
        if (e.kind === 'picture')
          return (
            <img
              key={i}
              alt=""
              style={{ ...style, position: 'absolute' }}
              src={e.data}
            />
          )
        if (e.kind === 'text')
          return (
            <div
              key={i}
              className="scene-text"
              style={{
                ...style,
                fontSize: e.size / 12.8 + 'cqw',
                color: e.color,
                fontWeight: e.bold ? 700 : 400,
              }}
            >
              {e.value}
            </div>
          )
        if (e.kind === 'chart') {
          const max = Math.max(1, ...e.data.values.map(Math.abs))
          return (
            <div className="bars" key={i} style={style}>
              {e.data.labels.map((l, k) => (
                <div className="bar-column" key={k}>
                  <strong>
                    {e.data.values[k]} {e.data.unit}
                  </strong>
                  <i
                    style={{
                      height:
                        Math.max(1, (Math.abs(e.data.values[k]) / max) * 72) +
                        '%',
                      background: themes[theme].orange,
                    }}
                  />
                  <span>{l}</span>
                </div>
              ))}
            </div>
          )
        }
        return (
          <div
            key={i}
            style={{
              ...style,
              background: e.color,
              borderRadius: e.kind === 'ellipse' ? '50%' : 0,
            }}
          />
        )
      })}
    </div>
  )
}
