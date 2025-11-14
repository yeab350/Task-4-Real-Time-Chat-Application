import React, { useState } from 'react'
import axios from 'axios'
import { useNavigate, Link } from 'react-router-dom'

const API = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '')

export default function Signup() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const navigate = useNavigate()

  async function submit(e) {
    e.preventDefault()
    try {
      const res = await axios.post(`${API}/auth/signup`, { name, email, password })
      localStorage.setItem('token', res.data.token)
      navigate('/chat')
    } catch (err) {
      const msg = err.response?.data?.message || err.response?.data?.errors?.[0]?.msg || 'Signup failed'
      alert(msg)
    }
  }

  return (
    <div className="mx-auto mt-24 max-w-md rounded-2xl border border-slate-200 bg-white/90 p-8 shadow-lg backdrop-blur">
      <h2 className="mb-6 text-3xl font-semibold tracking-tight text-slate-900">Sign up</h2>
      <form onSubmit={submit} className="space-y-4">
        <input
          className="w-full rounded-lg border border-slate-300 p-2.5 text-slate-900 placeholder-slate-400 shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/40"
          placeholder="Name"
          value={name}
          onChange={e => setName(e.target.value)}
        />
        <input
          className="w-full rounded-lg border border-slate-300 p-2.5 text-slate-900 placeholder-slate-400 shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/40"
          placeholder="Email"
          value={email}
          onChange={e => setEmail(e.target.value)}
        />
        <input
          type="password"
          className="w-full rounded-lg border border-slate-300 p-2.5 text-slate-900 placeholder-slate-400 shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/40"
          placeholder="Password"
          value={password}
          onChange={e => setPassword(e.target.value)}
        />
        <button className="w-full rounded-lg bg-green-600 px-4 py-2.5 text-white shadow-sm transition hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500/40 active:translate-y-px">Sign up</button>
      </form>
      <p className="mt-4 text-sm text-slate-600">Already have an account? <Link to="/login" className="text-blue-600 hover:underline">Login</Link></p>
    </div>
  )
}
