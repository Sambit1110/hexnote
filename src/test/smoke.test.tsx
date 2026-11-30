import { expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import App from '@/App'

it('runs the test setup', () => {
  expect(1 + 1).toBe(2)
})

it('renders the Hexnote shell', () => {
  render(<App />)
  expect(screen.getByText('Hexnote')).toBeInTheDocument()
})
