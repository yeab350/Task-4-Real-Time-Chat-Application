import React, { useCallback, useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import axios from 'axios'
import { useNavigate } from 'react-router-dom'

const API = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '')
const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000').replace(/\/$/, '')
const CUSTOM_ROOMS_KEY = 'rtchat.customRooms'
const PRESET_ROOMS = ['global', 'random']

function getToken() {
  return localStorage.getItem('token')
}

function loadCustomRooms() {
  if (typeof window === 'undefined') return []
  try {
    const stored = JSON.parse(window.localStorage.getItem(CUSTOM_ROOMS_KEY) || '[]')
    if (Array.isArray(stored)) {
      return stored.filter((room) => typeof room === 'string' && room.trim().length > 0)
    }
  } catch (err) {
    console.warn('Failed to parse stored rooms', err)
  }
  return []
}

function persistCustomRooms(rooms) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(CUSTOM_ROOMS_KEY, JSON.stringify(rooms))
}

function normalizeRoomName(value) {
  if (!value) return ''
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_ ]/gi, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

function normalizeMessage(payload) {
  const from = payload.from && typeof payload.from === 'object' ? payload.from._id : payload.from
  const to = payload.to && typeof payload.to === 'object' ? payload.to._id : payload.to
  return {
    _id: payload._id || `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    room: payload.room,
    from,
    fromName: payload.fromName || payload.from?.name || 'Unknown',
    fromAvatar: payload.fromAvatar || payload.from?.avatar || null,
    to,
    toName: payload.toName || payload.to?.name || null,
    text: payload.text || '',
    attachments: payload.attachments || [],
    createdAt: payload.createdAt || new Date().toISOString()
  }
}

function isImage(url) {
  return /\.(png|jpe?g|gif|webp|svg)$/i.test(url)
}

function filenameFromUrl(url) {
  try {
    const clean = url.split('?')[0]
    return decodeURIComponent(clean.substring(clean.lastIndexOf('/') + 1)) || 'attachment'
  } catch (err) {
    return 'attachment'
  }
}

export default function Chat() {
  const navigate = useNavigate()
  const [socket, setSocket] = useState(null)
  const [currentUser, setCurrentUser] = useState(null)
  const [users, setUsers] = useState([])
  const [onlineUsers, setOnlineUsers] = useState(new Set())
  const [room, setRoom] = useState('global')
  const [privateWith, setPrivateWith] = useState(null)
  const [messages, setMessages] = useState([])
  const [message, setMessage] = useState('')
  const [attachments, setAttachments] = useState([])
  const [uploading, setUploading] = useState(false)
  const [typingBy, setTypingBy] = useState(null)
  const [notifications, setNotifications] = useState([])
  const [statusMessage, setStatusMessage] = useState('')
  const [customRooms, setCustomRooms] = useState(() => loadCustomRooms())
  const [customRoomInput, setCustomRoomInput] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const messagesRef = useRef(null)
  const typingTimeoutRef = useRef(null)
  const fileInputRef = useRef(null)

  const getAuthHeaders = useCallback(() => ({ Authorization: `Bearer ${getToken()}` }), [])
  const allRooms = [...PRESET_ROOMS, ...customRooms]

  const syncCustomRooms = useCallback((nextRooms) => {
    setCustomRooms(nextRooms)
    persistCustomRooms(nextRooms)
  }, [])

  const clearStatus = useCallback(() => setStatusMessage(''), [])

  const handleRoomSwitch = useCallback((targetRoom) => {
    if (!targetRoom) return
    setRoom(targetRoom)
    setPrivateWith(null)
    clearStatus()
    setSearchTerm('')
  }, [clearStatus])

  const handleLogout = useCallback(() => {
    localStorage.removeItem('token')
    setSocket((prev) => {
      prev?.disconnect()
      return null
    })
    navigate('/login', { replace: true })
  }, [navigate])

  const handleRemoveCustomRoom = useCallback((target) => {
    const next = customRooms.filter((name) => name !== target)
    syncCustomRooms(next)
    if (room === target) {
      handleRoomSwitch('global')
    }
  }, [customRooms, handleRoomSwitch, room, syncCustomRooms])

  const handleCustomRoomSubmit = useCallback((event) => {
    event?.preventDefault()
    const normalized = normalizeRoomName(customRoomInput)
    if (!normalized || normalized.length < 3) {
      setStatusMessage('Room names must be at least 3 characters and alphanumeric.')
      return
    }
    if (!PRESET_ROOMS.includes(normalized) && !customRooms.includes(normalized)) {
      syncCustomRooms([...customRooms, normalized])
    }
    setCustomRoomInput('')
    clearStatus()
    handleRoomSwitch(normalized)
  }, [clearStatus, customRoomInput, customRooms, handleRoomSwitch, syncCustomRooms])

  useEffect(() => {
    if (!getToken()) {
      navigate('/login', { replace: true })
    }
  }, [navigate])

  const fetchInitialData = useCallback(async () => {
    if (!getToken()) return
    try {
      const [meRes, usersRes] = await Promise.all([
        axios.get(`${API}/auth/me`, { headers: getAuthHeaders() }),
        axios.get(`${API}/auth/users`, { headers: getAuthHeaders() })
      ])
      setCurrentUser(meRes.data)
      setUsers(usersRes.data)
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login', { replace: true })
        return
      }
      setStatusMessage('Failed to load user data. Please try again.')
      console.error('Initial data fetch failed', err)
    }
  }, [getAuthHeaders, navigate])

  useEffect(() => {
    fetchInitialData()
  }, [fetchInitialData])

  useEffect(() => {
    const token = getToken()
    if (!token) return
    const s = io(SOCKET_URL, { auth: { token } })
    setSocket(s)
    s.on('connect_error', (err) => {
      setStatusMessage(err.message || 'Socket connection failed')
    })
    return () => {
      s.disconnect()
    }
  }, [])

  const loadHistory = useCallback(async (targetRoom) => {
    if (!targetRoom) return
    try {
      const res = await axios.get(`${API}/chat/messages/${encodeURIComponent(targetRoom)}`, { headers: getAuthHeaders() })
      setMessages(res.data.map(normalizeMessage))
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login', { replace: true })
        return
      }
      setStatusMessage('Failed to load conversation history.')
      console.error('Load history failed', err)
    }
  }, [getAuthHeaders, navigate])

  useEffect(() => {
    if (!room) return
    setMessages([])
    setSearchTerm('')
    loadHistory(room)
    if (!socket) return
    socket.emit('joinRoom', room)
    return () => {
      socket.emit('leaveRoom', room)
    }
  }, [room, socket, loadHistory])

  useEffect(() => {
    if (!socket) return

    const handleMessage = (incoming) => {
      setMessages((prev) => [...prev, normalizeMessage(incoming)])
    }

    const handleTyping = ({ name, typing }) => {
      if (typing) {
        setTypingBy(name || 'Someone')
        window.clearTimeout(typingTimeoutRef.current)
        typingTimeoutRef.current = window.setTimeout(() => setTypingBy(null), 2000)
      } else {
        setTypingBy(null)
      }
    }

    const handleOnlineUsers = (list) => {
      setOnlineUsers(new Set(list.map((item) => item.userId)))
    }

    const handlePresence = (payload) => {
      setOnlineUsers((prev) => {
        const next = new Set(prev)
        if (payload.online) next.add(payload.userId)
        else next.delete(payload.userId)
        return next
      })
      if (payload.name) {
        const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`
        setNotifications((prev) => [...prev.slice(-4), {
          id,
          type: 'presence',
          message: `${payload.name} is ${payload.online ? 'online' : 'offline'}`,
          timestamp: Date.now()
        }])
      }
    }

    const handleNotification = (payload) => {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`
      setNotifications((prev) => [...prev.slice(-4), {
        id,
        type: 'direct',
        message: `${payload.fromName} sent you a message`,
        room: payload.room,
        timestamp: Date.now()
      }])
    }

    socket.on('message', handleMessage)
    socket.on('typing', handleTyping)
    socket.on('onlineUsers', handleOnlineUsers)
    socket.on('presence', handlePresence)
    socket.on('notification', handleNotification)

    return () => {
      socket.off('message', handleMessage)
      socket.off('typing', handleTyping)
      socket.off('onlineUsers', handleOnlineUsers)
      socket.off('presence', handlePresence)
      socket.off('notification', handleNotification)
    }
  }, [socket])

  useEffect(() => {
    const container = messagesRef.current
    if (!container) return
    if (typeof container.scrollTo === 'function') {
      container.scrollTo({ top: container.scrollHeight })
    } else {
      container.scrollTop = container.scrollHeight
    }
  }, [messages])

  useEffect(() => () => {
    window.clearTimeout(typingTimeoutRef.current)
  }, [])

  const handleSend = useCallback(() => {
    if (!socket || (!message.trim() && attachments.length === 0)) return
    const payload = {
      room,
      text: message.trim(),
      attachments
    }
    if (privateWith?.id) {
      payload.to = privateWith.id
    }
    socket.emit('message', payload)
    setMessage('')
    setAttachments([])
    setTypingBy(null)
    socket.emit('typing', { room, typing: false })
  }, [attachments, message, privateWith, room, socket])

  const handleTypingChange = (value) => {
    setMessage(value)
    socket?.emit('typing', { room, typing: value.length > 0 })
  }

  const handleSelectUser = async (user) => {
    if (!user || !socket) return
    if (user._id === currentUser?._id) {
      setStatusMessage('You cannot open a private chat with yourself.')
      return
    }
    try {
      const res = await axios.post(`${API}/chat/private/${user._id}`, {}, { headers: getAuthHeaders() })
      setPrivateWith({ id: user._id, name: user.name })
      setRoom(res.data.room)
      clearStatus()
    } catch (err) {
      if (err.response?.status === 400) {
        setStatusMessage(err.response.data?.message || 'Unable to start private chat.')
        return
      }
      if (err.response?.status === 401) {
        navigate('/login', { replace: true })
        return
      }
      setStatusMessage('Failed to start private chat.')
      console.error('Private room error', err)
    }
  }

  const handlePickFile = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const form = new FormData()
      form.append('file', file)
      const response = await axios.post(`${API}/chat/upload`, form, {
        headers: {
          ...getAuthHeaders()
        }
      })
      setAttachments((prev) => [...prev, response.data.url])
      clearStatus()
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login', { replace: true })
      } else {
        setStatusMessage('Upload failed. Please try another file.')
        console.error('Upload error', err)
      }
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const removeAttachment = (url) => {
    setAttachments((prev) => prev.filter((item) => item !== url))
  }

  const clearNotifications = () => setNotifications([])

  const visibleNotifications = notifications.slice().reverse()
  const trimmedSearch = searchTerm.trim().toLowerCase()
  const filteredMessages = trimmedSearch.length > 0
    ? messages.filter((msg) => {
      const haystack = [msg.text, msg.fromName, msg.toName, ...(msg.attachments || [])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(trimmedSearch)
    })
    : messages
  const isFiltering = trimmedSearch.length > 0
  const displayedMessages = filteredMessages

  return (
  <div className="mx-auto w-full max-w-none p-2 sm:p-4 lg:p-6">
      {statusMessage && (
        <div className="mb-3 rounded border border-red-200 bg-red-50 p-2 text-sm text-red-700">
          <div className="flex items-center justify-between">
            <span>{statusMessage}</span>
            <button onClick={clearStatus} className="text-xs uppercase tracking-wide text-red-500">Dismiss</button>
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_1fr] xl:grid-cols-[360px_1fr]">
        <div className="space-y-4 self-start lg:sticky lg:top-4">
          <div className="rounded-2xl border border-slate-200 bg-white/90 p-4 shadow-sm backdrop-blur">
            <h3 className="mb-2 font-semibold text-slate-800">People</h3>
            <div className="space-y-1">
              {users.map((user) => {
                const isActive = privateWith?.id === user._id
                const isOnline = onlineUsers.has(user._id)
                return (
                  <button
                    key={user._id}
                    onClick={() => handleSelectUser(user)}
                    className={`w-full rounded-lg px-3 py-2 text-left transition ${isActive ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{user.name}</span>
                      <span className={`ml-2 inline-flex h-2 w-2 rounded-full ${isOnline ? 'bg-green-500' : 'bg-slate-300'}`} />
                    </div>
                    <div className="text-xs text-slate-400">{user.email}</div>
                  </button>
                )
              })}
              {users.length === 0 && (
                <div className="text-sm text-slate-500">No other users yet.</div>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white/90 p-4 shadow-sm backdrop-blur">
            <h3 className="mb-2 font-semibold text-slate-800">Rooms</h3>
            {allRooms.map((key) => {
              const isActive = room === key
              const isCustomRoom = !PRESET_ROOMS.includes(key)
              return (
                <div key={key} className="mb-1 flex items-center gap-2">
                  <button
                    className={`flex-1 rounded-lg px-3 py-2 text-left transition ${isActive ? 'bg-slate-100 font-medium' : 'hover:bg-slate-50'}`}
                    onClick={() => handleRoomSwitch(key)}
                  >
                    #{key}
                  </button>
                  {isCustomRoom && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleRemoveCustomRoom(key)
                      }}
                      className="rounded-full border border-slate-200 px-2 text-xs text-slate-500 transition hover:border-red-200 hover:text-red-600"
                      title="Remove room"
                    >
                      ×
                    </button>
                  )}
                </div>
              )
            })}
            <form onSubmit={handleCustomRoomSubmit} className="mt-3 space-y-2">
              <input
                value={customRoomInput}
                onChange={(e) => setCustomRoomInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30"
                placeholder="Join or create #room"
              />
              <button
                type="submit"
                className="w-full rounded-lg border border-blue-600 px-3 py-2 text-sm font-medium text-blue-600 transition hover:bg-blue-50"
              >
                Join room
              </button>
            </form>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white/90 p-4 shadow-sm backdrop-blur">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-semibold text-slate-800">Notifications</h3>
              {notifications.length > 0 && (
                <button onClick={clearNotifications} className="text-xs uppercase tracking-wide text-blue-600 hover:underline">Clear</button>
              )}
            </div>
            {visibleNotifications.length === 0 ? (
              <div className="text-sm text-slate-500">No notifications yet.</div>
            ) : (
              <ul className="space-y-2 text-sm">
                {visibleNotifications.map((note) => (
                  <li key={note.id} className="rounded-lg border border-slate-100 bg-white p-2 shadow-sm">
                    <div className="font-medium text-slate-600">{note.message}</div>
                    <div className="text-xs text-slate-400">{new Date(note.timestamp).toLocaleTimeString()}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="flex-1">
          <div className="flex min-h-[80vh] flex-col rounded-2xl border border-slate-200 bg-white/90 p-4 shadow-lg backdrop-blur">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold">
                  {privateWith ? `Private with ${privateWith.name}` : `Room: #${room}`}
                </h3>
                {currentUser && (
                  <p className="text-xs text-slate-400">Signed in as {currentUser.name}</p>
                )}
              </div>
              <button
                onClick={handleLogout}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600 transition hover:bg-slate-50"
              >
                Logout
              </button>
            </div>

            <div className="mb-3 flex flex-col gap-2 md:flex-row md:items-center">
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30"
                placeholder="Search messages or names"
              />
              {isFiltering && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600 transition hover:bg-slate-50"
                >
                  Clear
                </button>
              )}
            </div>

            <div ref={messagesRef} className="flex-1 overflow-auto rounded-2xl border border-slate-200 bg-slate-50 p-4">
              {displayedMessages.length === 0 ? (
                <div className="text-center text-sm text-slate-500">
                  {isFiltering ? 'No messages match your search.' : 'No messages yet. Start the conversation!'}
                </div>
              ) : (
                displayedMessages.map((msg) => {
                  const isMine = currentUser && msg.from === currentUser._id
                  return (
                    <div key={msg._id} className={`${isMine ? 'mb-3 text-right' : 'mb-3 text-left'}`}>
                      <div className="text-xs uppercase tracking-wide text-slate-400">
                        {isMine ? 'You' : msg.fromName}
                      </div>
                      <div className={`mt-1 inline-block max-w-[90%] rounded-2xl px-4 py-3 text-sm shadow-sm ${isMine ? 'bg-blue-600 text-white' : 'bg-white text-slate-800 border border-slate-200'}`}>
                        {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="mt-2 space-y-2">
                            {msg.attachments.map((url) => (
                              <div key={`${msg._id}-${url}`} className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                                {isImage(url) ? (
                                  <img src={url} alt={filenameFromUrl(url)} className="max-h-48 w-full rounded object-cover" />
                                ) : (
                                  <a href={url} target="_blank" rel="noreferrer" className="text-blue-600 underline">
                                    {filenameFromUrl(url)}
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-slate-400">{new Date(msg.createdAt).toLocaleString()}</div>
                    </div>
                  )
                })
              )}
            </div>

            {typingBy && (
              <div className="mt-2 text-sm text-slate-500">{`${typingBy} is typing…`}</div>
            )}

            {attachments.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {attachments.map((url) => (
                  <div key={url} className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs text-blue-700">
                    <span className="truncate max-w-[180px]">{filenameFromUrl(url)}</span>
                    <button onClick={() => removeAttachment(url)} className="font-semibold text-blue-600">×</button>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-3 flex flex-col gap-2">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={message}
                  onChange={(e) => handleTypingChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      handleSend()
                    }
                  }}
                  className="w-full flex-1 rounded-lg border border-slate-300 p-2.5 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/40"
                  placeholder="Type a message"
                />
                <button
                  onClick={handlePickFile}
                  disabled={uploading}
                  className="rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                >
                  {uploading ? 'Uploading…' : 'Attach'}
                </button>
                <button
                  onClick={handleSend}
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/40 sm:w-auto"
                >
                  Send
                </button>
              </div>
              <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
