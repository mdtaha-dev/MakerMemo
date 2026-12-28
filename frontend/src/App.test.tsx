import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('home layout', () => {
  it('keeps the dock outside the animated screen wrapper, without the removed speaker mute toggle, and with one Proof heading', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ supabase_url: null, supabase_publishable_key: null, supabase_enabled: false }),
    }))
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true, addListener: vi.fn(), removeListener: vi.fn() }))
    const { container } = render(<App />)
    const dock = await screen.findByRole('navigation', { name: 'Primary navigation' })
    expect(screen.queryByRole('button', { name: 'Mute sounds' })).toBeNull()
    const animated = container.querySelector('.screen-enter')
    expect(animated).not.toBeNull()
    expect(animated!.contains(dock)).toBe(false)
    expect(screen.getAllByRole('heading', { name: 'Proof' })).toHaveLength(1)
  })
})
