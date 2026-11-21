import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider, useAuth } from './AuthContext'
import * as localAuth from '../lib/localAuth'

function TestConsumer() {
  const { user, profile, loading, signIn, signInDemo, signUp, signOut } = useAuth()
  return (
    <div>
      <div data-testid="user">{user?.email ?? 'none'}</div>
      <div data-testid="profile">{profile?.full_name ?? 'none'}</div>
      <div data-testid="loading">{String(loading)}</div>
      <button data-testid="signin" onClick={() => signIn('a@b.c', 'p')}>signin</button>
      <button data-testid="signdemo" onClick={signInDemo}>signdemo</button>
      <button data-testid="signup" onClick={() => signUp('a@b.c', 'p', 'N', 'S')}>signup</button>
      <button data-testid="signout" onClick={signOut}>signout</button>
    </div>
  )
}

function TestWrapper({ children }: { children: React.ReactNode }) {
  return (
    <MemoryRouter initialEntries={['/']}>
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

describe('AuthContext', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('init with no session => null user/profile, loading false', async () => {
    vi.mocked(localAuth.getStoredSession).mockReturnValue(null)
    render(<TestWrapper><TestConsumer /></TestWrapper>)
    expect(screen.getByTestId('user').textContent).toBe('none')
    expect(screen.getByTestId('profile').textContent).toBe('none')
    expect(screen.getByTestId('loading').textContent).toBe('false')
  })

  it('init with valid stored session loads profile', async () => {
    vi.mocked(localAuth.getStoredSession).mockReturnValue({ id: 'u1', email: 'a@b.c' })
    vi.mocked(localAuth.loadProfileLocal).mockResolvedValue({
      id: 'u1', email: 'a@b.c', full_name: 'Teacher', role: 'admin', school_id: 'school',
      school: { id: 'school', name: 'School' }, created_at: 't', updated_at: 't',
    } as any)
    render(<TestWrapper><TestConsumer /></TestWrapper>)
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.getByTestId('user').textContent).toBe('a@b.c')
    expect(screen.getByTestId('profile').textContent).toBe('Teacher')
    expect(screen.getByTestId('loading').textContent).toBe('false')
  })

  it('signIn calls signInLocal with email and password', async () => {
    vi.mocked(localAuth.getStoredSession).mockReturnValue(null)
    vi.mocked(localAuth.signInLocal).mockResolvedValue({
      user: { id: 'u1', email: 'a@b.c' },
      profile: { id: 'u1', email: 'a@b.c', full_name: 'T', role: 'admin', school_id: 'school', school: { id: 'school', name: 'S' }, created_at: 't', updated_at: 't' } as any,
    })
    render(<TestWrapper><TestConsumer /></TestWrapper>)
    fireEvent.click(screen.getByTestId('signin'))
    expect(vi.mocked(localAuth.signInLocal)).toHaveBeenCalledWith('a@b.c', 'p')
  })

  it('signInDemo can be called twice (idempotent entry point)', async () => {
    vi.mocked(localAuth.getStoredSession).mockReturnValue(null)
    vi.mocked(localAuth.signInDemoLocal)
      .mockResolvedValue({ user: { id: 'u1', email: 'demo@bejkhonda.edu.bd' }, profile: {} as any })
    render(<TestWrapper><TestConsumer /></TestWrapper>)
    fireEvent.click(screen.getByTestId('signdemo'))
    fireEvent.click(screen.getByTestId('signdemo'))
    expect(vi.mocked(localAuth.signInDemoLocal)).toHaveBeenCalledTimes(2)
  })

  it('signOut calls signOutLocal', async () => {
    vi.mocked(localAuth.signOutLocal).mockResolvedValue(undefined)
    render(<TestWrapper><TestConsumer /></TestWrapper>)
    fireEvent.click(screen.getByTestId('signout'))
    expect(vi.mocked(localAuth.signOutLocal)).toHaveBeenCalled()
  })
})
