import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DemoRolePicker } from './DemoRolePicker'

describe('DemoRolePicker', () => {
  afterEach(() => {
    cleanup()
  })

  it('renders all four seeded demo role buttons and the non-secret helper note', () => {
    const onSelectEmail = vi.fn()
    render(<DemoRolePicker onSelectEmail={onSelectEmail} />)

    expect(
      screen.getByText('Fills demo email only — enter your local demo password.'),
    ).toBeInTheDocument()

    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(4)
    for (const button of buttons) {
      expect(button).toHaveAttribute('type', 'button')
    }

    expect(screen.getByText('seller01@demo.agriconnentor.local')).toBeInTheDocument()
    expect(screen.getByText('buyer01@demo.agriconnentor.local')).toBeInTheDocument()
    expect(screen.getByText('both01@demo.agriconnentor.local')).toBeInTheDocument()
    expect(screen.getByText('transporter01@demo.agriconnentor.local')).toBeInTheDocument()
  })

  it('passes only the selected demo email when a role button is clicked', () => {
    const onSelectEmail = vi.fn()
    render(<DemoRolePicker onSelectEmail={onSelectEmail} />)

    fireEvent.click(screen.getByRole('button', { name: /seller01@demo\.agriconnentor\.local/i }))
    fireEvent.click(screen.getByRole('button', { name: /buyer01@demo\.agriconnentor\.local/i }))
    fireEvent.click(screen.getByRole('button', { name: /both01@demo\.agriconnentor\.local/i }))
    fireEvent.click(
      screen.getByRole('button', { name: /transporter01@demo\.agriconnentor\.local/i }),
    )

    expect(onSelectEmail).toHaveBeenCalledTimes(4)
    expect(onSelectEmail).toHaveBeenNthCalledWith(1, 'seller01@demo.agriconnentor.local')
    expect(onSelectEmail).toHaveBeenNthCalledWith(2, 'buyer01@demo.agriconnentor.local')
    expect(onSelectEmail).toHaveBeenNthCalledWith(3, 'both01@demo.agriconnentor.local')
    expect(onSelectEmail).toHaveBeenNthCalledWith(4, 'transporter01@demo.agriconnentor.local')
  })
})
