import { useState } from 'react'
import type { Draft, Platform } from './types'

const X_MAX_CHARS = 280
const NO_SUPPORTED_DRAFT_MESSAGE = "Couldn't create a supported draft. Try again or add detail"

type Props = {
  drafts: Draft[]
  edited: Record<string, string>
  onEdit: (platform: Platform, text: string) => void
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return <button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
}

export default function Drafts({ drafts, edited, onEdit }: Props) {
  if (drafts.length === 0) return null

  return (
    <section style={{ marginTop: 28 }}>
      <h2>Drafts (editable — nothing is published automatically)</h2>

      {drafts.map((draft) => {
        const text = edited[draft.platform] ?? draft.content
        const unsupported = draft.sentences.filter((s) => !s.supported)
        const xTooLong = draft.platform === 'x' && text.length > X_MAX_CHARS
        const noSupportedContent = draft.content.length === 0

        return (
          <div
            key={draft.platform}
            style={{ marginTop: 20, padding: 12, border: '1px solid #ccc' }}
          >
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 8 }}>
              <h3 style={{ margin: 0, textTransform: 'uppercase' }}>{draft.platform}</h3>
              {!noSupportedContent && <CopyButton text={text} />}
              {draft.platform === 'x' && !noSupportedContent && (
                <span style={{ color: xTooLong ? '#900' : '#555', fontSize: 13 }}>
                  {text.length}/{X_MAX_CHARS} characters
                  {xTooLong ? ' — over X limit' : ''}
                </span>
              )}
            </div>

            {noSupportedContent ? (
              <p role="alert">{NO_SUPPORTED_DRAFT_MESSAGE}</p>
            ) : (
              <>
                <label htmlFor={`draft-${draft.platform}`} style={{ display: 'block', marginBottom: 6 }}>
                  Edit draft
                </label>
                <textarea
                  id={`draft-${draft.platform}`}
                  value={text}
                  onChange={(e) => onEdit(draft.platform, e.target.value)}
                  rows={draft.platform === 'x' ? 5 : 9}
                  style={{ width: '100%', padding: 10, fontSize: 14, lineHeight: 1.4 }}
                />
              </>
            )}

            {draft.warnings.map((w, i) => (
              <p key={i} style={{ color: '#900', margin: '6px 0' }}>{w}</p>
            ))}

            {unsupported.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <strong>Unsupported sentences (not included in draft content):</strong>
                <ul>
                  {unsupported.map((s, i) => (
                    <li
                      key={i}
                      style={{ border: '1px solid #d33', background: '#fff4f4', padding: 8, marginBottom: 6 }}
                    >
                      <span>{s.text}</span>{' '}
                      <em>({s.reason})</em>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p style={{ fontSize: 13, color: '#555' }}>
              Facts used:{' '}
              {draft.facts_used.length ? (
                draft.facts_used.map((fact, i) => (
                  <span key={i}>
                    {i > 0 ? '; ' : ''}&ldquo;{fact}&rdquo;
                  </span>
                ))
              ) : (
                'none'
              )}
            </p>

            {draft.missing_information.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <strong>Missing information (add to your recording if known):</strong>
                <ul>
                  {draft.missing_information.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}
