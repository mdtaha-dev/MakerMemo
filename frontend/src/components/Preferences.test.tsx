import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Preferences from './Preferences'
import { getMe } from '../lib/api'

vi.mock('../lib/api', () => ({ getMe: vi.fn(), updateMe: vi.fn() }))

const config = {
  supabase_url: 'https://example.supabase.co',
  supabase_publishable_key: 'key',
  supabase_enabled: true,
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Preferences layout', () => {
  it('shows labelled fields with placeholders, segmented controls, a chevron back button, and Sign out', async () => {
    vi.mocked(getMe).mockResolvedValue({
      id: 'u1',
      email: 'dev@example.com',
      display_name: 'Taha',
      role: 'Builder',
      language: 'english',
      tone: 'natural',
    })
    const onSignOut = vi.fn()
    render(<Preferences config={config} onBack={() => {}} onSignOut={onSignOut} onSaved={() => {}} onAuthExpired={() => {}} />)

    const name = await screen.findByLabelText('Name')
    const role = screen.getByLabelText('Role')
    expect(name.getAttribute('placeholder')).toBe('Your name')
    expect(role.getAttribute('placeholder')).toBe('e.g. Indie developer')
    expect(name.className).toContain('form-field')
    expect(role.className).toContain('form-field')

    const language = screen.getByRole('button', { name: 'English' })
    const tone = screen.getByRole('button', { name: 'natural' })
    expect(language.getAttribute('aria-pressed')).toBe('true')
    expect(tone.getAttribute('aria-pressed')).toBe('true')
    expect(language.parentElement?.className).toContain('bg-[#2438B8]/[0.08]')
    expect(tone.parentElement?.className).toContain('bg-[#2438B8]/[0.08]')
    expect(language.className).toContain('glass-droplet')
    expect(tone.className).toContain('glass-droplet')

    const back = screen.getByRole('button', { name: 'Back' })
    expect(back.className).toContain('btn-quiet')
    expect(back.querySelector('.material-symbols-outlined')?.textContent).toBe('chevron_left')
    const signOut = screen.getByRole('button', { name: 'Sign out' })
    await waitFor(() => expect(signOut.className).toContain('btn-secondary'))
  })
})
