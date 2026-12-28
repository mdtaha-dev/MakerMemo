import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Dropdown from './Dropdown'

const options = [
  { value: 'p1', label: 'MakerMemo' },
  { value: 'p2', label: 'Side Project' },
]

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('accessible Dropdown', () => {
  it('exposes listbox ARIA and supports arrows, Enter, Escape, type-ahead, and outside click', () => {
    const onChange = vi.fn()
    render(<Dropdown id="project-picker" value="" options={options} onChange={onChange} placeholder="Select a project" />)
    const trigger = screen.getByRole('combobox')
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(trigger.className).toContain('form-field')
    expect(trigger.querySelector('.dropdown-chevron')).toBeTruthy()
    expect(trigger.textContent).toContain('Select a project')

    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const list = screen.getByRole('listbox')
    expect(trigger.getAttribute('aria-controls')).toBe(list.id)
    expect(list.parentElement).toBe(document.body)
    expect(list.className).toContain('z-[45]')
    expect(list.className).toContain('fixed')
    expect(list.className).toContain('dropdown-open')
    expect(screen.getAllByRole('option')).toHaveLength(2)
    expect(trigger.querySelector('.dropdown-chevron')?.className).toContain('rotate-180')
    expect(trigger.getAttribute('aria-activedescendant')).toBe('project-picker-option-0')

    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    expect(trigger.getAttribute('aria-activedescendant')).toBe('project-picker-option-1')
    fireEvent.keyDown(trigger, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith('p2')
    expect(screen.queryByRole('listbox')).toBeNull()

    fireEvent.keyDown(trigger, { key: 'M' })
    expect(screen.getByRole('listbox')).toBeTruthy()
    expect(trigger.getAttribute('aria-activedescendant')).toBe('project-picker-option-0')
    fireEvent.keyDown(trigger, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()

    fireEvent.keyDown(trigger, { key: 'S' })
    expect(screen.getByRole('listbox')).toBeTruthy()
    expect(trigger.getAttribute('aria-activedescendant')).toBe('project-picker-option-1')
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})
