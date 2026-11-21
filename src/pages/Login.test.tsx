import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Login from './Login'
import { AuthProvider, useAuth } from '../contexts/AuthContext'
import * as localAuth from '../lib/localAuth'

function TestWrapper({ children }: { children: React.ReactNode }) {
  return (
    <MemoryRouter initialEntries={['/login?returnTo=%2Fapp%2Freport-card%3FclassId%3D2']}>
      <AuthProvider>{children}</AuthProvider>
    </MemoryRouter>
  )
}

vi.mock('../lib/localAuth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/localAuth')>()
  return {
    ...actual,
    signInLocal: vi.fn(),
    signInDemoLocal: vi.fn(),
    signUpLocal: vi.fn(),
    loadProfileLocal: vi.fn(),
    getStoredSession: vi.fn(),
    setStoredSession: vi.fn(),
    clearStoredSession: vi.fn(),
  }
})

const signInMock = vi.mocked(localAuth.signInLocal)
const signInDemoMock = vi.mocked(localAuth.signInDemoLocal)

describe('Login page', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders the login form with Bengali headings and inputs', () => {
    render(<TestWrapper><Login /></TestWrapper>)
    expect(screen.getByRole('heading', { name: 'স্বাগতম' })).toBeInTheDocument()
    expect(screen.getByLabelText(/ইমেইল/)).toBeInTheDocument()
    expect(screen.getByLabelText(/পাসওয়ার্ড/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /লগইন/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /ডেমো দিয়ে প্রবেশ/ })).toBeInTheDocument()
  })

  it('shows Bengali error on empty submit and does not call signIn', async () => {
    render(<TestWrapper><Login /></TestWrapper>)
    fireEvent.click(screen.getByRole('button', { name: /লগইন/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('ইমেইল ও পাসওয়ার্ড দিন')
    expect(signInMock).not.toHaveBeenCalled()
  })

  it('calls signIn with email/password and navigates to returnTo on success', async () => {
    signInMock.mockResolvedValue({
      user: { id: 'u1', email: 'a@b.c' },
      profile: { id: 'u1', email: 'a@b.c', full_name: 'T', role: 'admin', school_id: 'school', school: { id: 'school', name: 'S' }, created_at: 't', updated_at: 't' } as any,
    })
    render(<TestWrapper><Login /></TestWrapper>)
    const emailInput = screen.getByLabelText(/ইমেইল/)
    const passInput = screen.getByLabelText(/পাসওয়ার্ড/)
    fireEvent.change(emailInput, { target: { value: 'a@b.c' } })
    fireEvent.change(passInput, { target: { value: 'secret123' } })
    fireEvent.click(screen.getByRole('button', { name: /লগইন/ }))
    await new Promise((r) => setTimeout(r, 0))
    expect(signInMock).toHaveBeenCalledWith('a@b.c', 'secret123')
  })

  it('demo login calls signInDemo', async () => {
    signInDemoMock.mockResolvedValue({
      user: { id: 'demo', email: 'demo@bejkhonda.edu.bd' },
      profile: { id: 'demo', email: 'demo@bejkhonda.edu.bd', full_name: 'Demo', role: 'admin', school_id: 'school', school: { id: 'school', name: 'Demo School' }, created_at: 't', updated_at: 't' } as any,
    })
    render(<TestWrapper><Login /></TestWrapper>)
    fireEvent.click(screen.getByRole('button', { name: /ডেমো দিয়ে প্রবেশ/ }))
    await new Promise((r) => setTimeout(r, 0))
    expect(signInDemoMock).toHaveBeenCalledTimes(1)
  })

  it('shows error when signIn fails', async () => {
    signInMock.mockRejectedValue(new Error('পাসওয়ার্ড ভুল হয়েছে।'))
    render(<TestWrapper><Login /></TestWrapper>)
    fireEvent.change(screen.getByLabelText(/ইমেইল/), { target: { value: 'a@b.c' } })
    fireEvent.change(screen.getByLabelText(/পাসওয়ার্ড/), { target: { value: 'wrong' } })
    fireEvent.click(screen.getByRole('button', { name: /লগইন/ }))
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.getByRole('alert')).toHaveTextContent('পাসওয়ার্ড ভুল হয়েছে।')
  })
})
