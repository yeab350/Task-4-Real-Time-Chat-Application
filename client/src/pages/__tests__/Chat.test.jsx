import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import Chat from '../Chat'

const { axiosMock, ioMock, buildSocket } = vi.hoisted(() => {
  return {
    axiosMock: {
      get: vi.fn(),
      post: vi.fn()
    },
    ioMock: vi.fn(),
    buildSocket: () => ({
      on: vi.fn(),
      off: vi.fn(),
      emit: vi.fn(),
      disconnect: vi.fn()
    })
  }
})

const mockNavigate = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate
  }
})

vi.mock('axios', () => ({
  default: axiosMock
}))

let mockSocket

vi.mock('socket.io-client', () => ({
  io: (...args) => ioMock(...args)
}))

describe('Chat page', () => {
  beforeEach(() => {
    mockNavigate.mockReset()
    axiosMock.get.mockReset()
    axiosMock.post.mockReset()
    ioMock.mockReset()
    mockSocket = buildSocket()
    ioMock.mockReturnValue(mockSocket)
    window.localStorage.clear()

    axiosMock.get.mockImplementation(() => Promise.resolve({ data: [] }))
    axiosMock.post.mockImplementation(() => Promise.resolve({ data: {} }))
  })

  it('redirects to login when no token is present', async () => {
    render(
      <MemoryRouter>
        <Chat />
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/login', { replace: true })
    })
    expect(ioMock).not.toHaveBeenCalled()
  })

  it('loads initial data and renders fetched messages', async () => {
    window.localStorage.setItem('token', 'test-token')

    axiosMock.get.mockImplementation((url) => {
      if (url.includes('/auth/me')) {
        return Promise.resolve({ data: { _id: 'u1', name: 'Alice' } })
      }
      if (url.includes('/auth/users')) {
        return Promise.resolve({ data: [{ _id: 'u2', name: 'Bob', email: 'bob@example.com' }] })
      }
      if (url.includes('/chat/messages/')) {
        return Promise.resolve({
          data: [
            {
              _id: 'm1',
              room: 'global',
              from: { _id: 'u2', name: 'Bob' },
              text: 'Hello there!',
              createdAt: new Date().toISOString(),
              attachments: []
            }
          ]
        })
      }
      return Promise.reject(new Error(`Unhandled GET: ${url}`))
    })

    render(
      <MemoryRouter>
        <Chat />
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(screen.getByText('Hello there!')).toBeInTheDocument()
    })

    expect(ioMock).toHaveBeenCalled()
    expect(mockSocket.emit).toHaveBeenCalledWith('joinRoom', 'global')
    expect(screen.getByText('bob@example.com')).toBeInTheDocument()
  })
})
