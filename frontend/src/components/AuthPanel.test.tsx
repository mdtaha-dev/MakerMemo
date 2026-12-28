import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AuthPanel from './AuthPanel'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('AuthPanel layout', () => {
  it('orders the card top to bottom as specified', () => {
    render(<AuthPanel supabaseUrl="https://example.supabase.co" anonKey="key" onSignedIn={() => {}} onClose={() => {}} />)
    const ordered = [
      screen.getByRole('button', { name: 'Back' }),
      screen.getByRole('heading', { name: 'Welcome back' }),
      screen.getByText('Optional. Save projects and check-ins.'),
      screen.getByRole('tablist', { name: 'Account mode' }),
      screen.getByLabelText('Email'),
      screen.getByLabelText('Password'),
      document.querySelector('form button[type="submit"]') as HTMLElement,
      screen.getByRole('button', { name: 'Continue without account' }),
      screen.getByText(/^Privacy:/),
    ]
    for (let i = 1; i < ordered.length; i++) {
      expect(ordered[i - 1].compareDocumentPosition(ordered[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    expect(ordered[0].querySelector('.material-symbols-outlined')?.textContent).toBe('chevron_left')
    expect(ordered[6].className).toContain('w-full')
    expect(ordered[7].className).toContain('text-muted')
    expect(ordered[7].className).toContain('underline')
  })
})
