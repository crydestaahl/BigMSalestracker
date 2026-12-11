import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sqlite3 from 'sqlite3'
import dotenv from 'dotenv'
import session from 'express-session'
import passport from 'passport'
import { Strategy as GoogleStrategy } from 'passport-google-oauth20'

dotenv.config()

const app = express()
const port = Number(process.env.PORT || 3001)
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const dataDir = path.join(__dirname, 'data')
const dbPath = path.join(dataDir, 'bigmsales.db')
const META_TOKEN = process.env.META_TOKEN?.trim()
const allowedAdmins = (process.env.ALLOWED_ADMIN_EMAILS || '')
  .split(',')
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean)
const baseUrl = process.env.BASE_URL || 'http://localhost:5173'
const devLoginEnabled = process.argv.includes('--dev-login') && (!process.env.NODE_ENV || process.env.NODE_ENV === 'development')
const googleLoginEnabled = Boolean(
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_ID !== 'your-google-client-id'
  && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_CLIENT_SECRET !== 'your-google-client-secret',
)

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true })
}

const db = new sqlite3.Database(dbPath)

const runDb = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(err) {
      if (err) {
        reject(err)
        return
      }
      resolve({ id: this.lastID, changes: this.changes })
    })
  })

const allDb = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) {
        reject(err)
        return
      }
      resolve(rows)
    })
  })

function initDatabase() {
  db.serialize(() => {
    db.run(`
      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY,
        erc TEXT UNIQUE,
        source_key TEXT,
        name TEXT,
        venue TEXT,
        city TEXT,
        capacity INTEGER,
        image TEXT,
        date TEXT,
        price REAL,
        sold_qty INTEGER,
        revenue REAL,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `)

    db.all('PRAGMA table_info(events)', (err, columns) => {
      if (!err && columns && !columns.some((column) => column.name === 'source_key')) {
        db.run('ALTER TABLE events ADD COLUMN source_key TEXT')
      }
    })

    db.run(`
      CREATE TABLE IF NOT EXISTS event_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id TEXT,
        sold_qty INTEGER,
        revenue REAL,
        price REAL,
        capacity INTEGER,
        recorded_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(event_id) REFERENCES events(id)
      )
    `)
  })
}

function normalizeImageUrl(url) {
  if (!url || typeof url !== 'string') {
    return ''
  }

  const normalized = url
    .replace(/width=\d+/i, 'width=1600')
    .replace(/height=\d+/i, 'height=900')
    .replace(/fit=scale-down/i, 'fit=crop')

  return normalized
}

function normalizeEvent(event, index = 0) {
  const sales = event?.sales ?? {}
  const venue = event?.ven ?? {}
  const gfs = Array.isArray(event?.gfs) ? event.gfs : []
  const price = Number(gfs[0]?.pIncVatLo ?? gfs[0]?.pIncVatHi ?? 0)
  const soldQty = Number(sales?.soldQtyNet ?? sales?.totQtyNet ?? 0)
  const revenue = Number(sales?.salesAmtNet ?? sales?.totAmtNetExFree ?? 0)
  const capacity = Number(sales?.totCapacity ?? 0)
  const image = normalizeImageUrl(event?.img?.main || event?.img?.high || event?.img?.thumb || '')

  return {
    id: event?.erc ?? `event-${index}`,
    erc: event?.erc ?? `event-${index}`,
    name: event?.name ?? 'Evenemang',
    venue: venue?.name ?? 'Okänd lokal',
    city: venue?.city ?? 'Sverige',
    price,
    soldQty,
    revenue,
    capacity,
    image,
    date: event?.startLocal ?? new Date().toISOString(),
  }
}

async function syncTicksterEvents(salesTrackerKey) {
  const url = new URL('https://manager.tickster.com/Statistics/SalesTracker/Api.ashx')
  url.searchParams.set('keys', salesTrackerKey)
  const response = await fetch(url)

  if (!response.ok) {
    throw new Error(`Tickster API error: ${response.status}`)
  }

  const data = await response.json()

  if (!Array.isArray(data)) {
    return []
  }

  const events = data.map(normalizeEvent)

  for (const event of events) {
    await runDb(
      `
        INSERT INTO events (id, erc, source_key, name, venue, city, capacity, image, date, price, sold_qty, revenue, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(id)
        DO UPDATE SET
          erc = excluded.erc,
          source_key = excluded.source_key,
          name = excluded.name,
          venue = excluded.venue,
          city = excluded.city,
          capacity = excluded.capacity,
          image = excluded.image,
          date = excluded.date,
          price = excluded.price,
          sold_qty = excluded.sold_qty,
          revenue = excluded.revenue,
          updated_at = CURRENT_TIMESTAMP
      `,
      [
        event.id,
        event.erc,
        salesTrackerKey,
        event.name,
        event.venue,
        event.city,
        event.capacity,
        event.image,
        event.date,
        event.price,
        event.soldQty,
        event.revenue,
      ],
    )

    await runDb(
      `
        INSERT INTO event_history (event_id, sold_qty, revenue, price, capacity, recorded_at)
        VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      `,
      [event.id, event.soldQty, event.revenue, event.price, event.capacity],
    )
  }

  return events
}

async function getStoredEvents(keyFilter = null) {
  const sql = keyFilter
    ? 'SELECT * FROM events WHERE source_key = ? ORDER BY updated_at DESC'
    : 'SELECT * FROM events ORDER BY updated_at DESC'
  const params = keyFilter ? [String(keyFilter)] : []
  const rows = await allDb(sql, params)

  return rows.map((row) => ({
    erc: row.erc,
    name: row.name,
    venue: row.venue,
    city: row.city,
    price: Number(row.price || 0),
    soldQty: Number(row.sold_qty || 0),
    revenue: Number(row.revenue || 0),
    capacity: Number(row.capacity || 0),
    image: row.image,
    date: row.date,
    sourceKey: row.source_key,
  }))
}

app.use(express.json())
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'bigm-dev-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 8,
    },
  }),
)
app.use(passport.initialize())
app.use(passport.session())

passport.serializeUser((user, done) => {
  done(null, user)
})

passport.deserializeUser((user, done) => {
  done(null, user)
})

if (googleLoginEnabled) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: `${baseUrl}/auth/google/callback`,
      },
      async (_accessToken, _refreshToken, profile, done) => {
        const email = profile?.emails?.[0]?.value?.toLowerCase()

        if (!email || !allowedAdmins.includes(email)) {
          return done(null, false, { message: 'Access denied' })
        }

        return done(null, {
          id: profile.id,
          email,
          name: profile.displayName,
        })
      },
    ),
  )
}

const requireAuth = (req, res, next) => {
  if (!req.isAuthenticated || !req.isAuthenticated()) {
    return res.status(401).json({ error: 'Unauthorized' })
  }
  next()
}

app.get('/api/me', (req, res) => {
  if (!req.isAuthenticated || !req.isAuthenticated()) {
    return res.json({
      authenticated: false,
      devLoginAvailable: devLoginEnabled && req.hostname === 'localhost',
      googleLoginAvailable: googleLoginEnabled,
    })
  }

  return res.json({
    authenticated: true,
    user: req.user,
  })
})

if (devLoginEnabled) {
  app.post('/auth/dev', (req, res, next) => {
    if (req.hostname !== 'localhost' || req.get('origin') !== `http://${req.get('host')}`) {
      return res.status(403).json({ error: 'Utvecklarinloggning kräver en lokal begäran från samma adress.' })
    }

    const user = { id: 'local-dev', name: 'Lokal utvecklare' }
    return req.logIn(user, (error) => {
      if (error) {
        return next(error)
      }

      return res.json({ authenticated: true, user })
    })
  })
}

if (googleLoginEnabled) {
  app.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email'] }))

  app.get(
    '/auth/google/callback',
    passport.authenticate('google', {
      failureRedirect: '/login?error=denied',
      failureMessage: true,
      successRedirect: '/',
    }),
  )
} else {
  app.get('/auth/google', (_req, res) => {
    res.status(500).json({ error: 'Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.' })
  })

  app.get('/auth/google/callback', (_req, res) => {
    res.status(500).json({ error: 'Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.' })
  })
}

app.post('/auth/logout', (req, res) => {
  req.logout(() => {
    req.session.destroy(() => {
      res.json({ success: true })
    })
  })
})

app.get('/login', (req, res) => {
  const denied = req.query.error === 'denied'
  res.type('html').send(`
    <!doctype html>
    <html>
      <head><meta charset="utf-8" /><title>Big M Productions</title></head>
      <body style="font-family: sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; background:#f3f4f3;">
        <div style="background:#fff; border-radius:16px; padding:32px; text-align:center; box-shadow:0 12px 40px rgba(0,0,0,0.08);">
          <h2 style="margin-bottom:16px;">Big M Productions</h2>
          ${denied ? '<p style="color:#b42318; margin-bottom:16px;">Du har inte behörighet att logga in.</p>' : '<p style="margin-bottom:20px;">Logga in för att öppna dashboardet.</p>'}
          <a href="/auth/google" style="display:inline-block; background:#1f6f38; color:white; padding:12px 18px; border-radius:10px; text-decoration:none; font-weight:600;">Logga in med Google</a>
        </div>
      </body>
    </html>
  `)
})

app.get('/api/events', requireAuth, async (req, res) => {
  try {
    const keyFilter = req.query.key ? String(req.query.key).trim() : null
    const events = await getStoredEvents(keyFilter)
    res.json(events)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.post('/api/events/sync', requireAuth, async (req, res) => {
  const key = typeof req.body?.salesTrackerKey === 'string' ? req.body.salesTrackerKey.trim() : ''
  if (!key) {
    return res.status(400).json({ error: 'Ange en Tickster SalesTracker-nyckel.' })
  }

  try {
    const events = await syncTicksterEvents(key)
    res.json({ success: true, count: events.length })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.get('/api/meta', requireAuth, async (req, res) => {
  if (!META_TOKEN) {
    return res.json({ data: [], paging: { next: null } })
  }

  try {
    const account = req.query.account || '895257802003816'
    const campaign = req.query.campaign || null
    const since = req.query.since || '2024-01-01'
    const until = req.query.until || new Date().toISOString().slice(0, 10)

    const baseUrl = new URL(`https://graph.facebook.com/v25.0/act_${account}/insights`)
    baseUrl.searchParams.set('fields', 'campaign_id,campaign_name,spend,clicks,impressions,date_start,date_stop')
    baseUrl.searchParams.set('level', 'campaign')
    baseUrl.searchParams.set('time_range[since]', since)
    baseUrl.searchParams.set('time_range[until]', until)
    baseUrl.searchParams.set('access_token', META_TOKEN)

    let currentUrl = new URL(baseUrl.toString())
    const allRows = []

    while (currentUrl) {
      const response = await fetch(currentUrl.toString())
      const payload = await response.json()

      if (payload?.error) {
        throw new Error(payload.error.message || 'Meta API fel')
      }

      const rows = Array.isArray(payload?.data) ? payload.data : []
      allRows.push(...rows)

      if (!payload?.paging?.next) {
        currentUrl = null
        break
      }

      currentUrl = new URL(payload.paging.next)
    }

    const filteredData = campaign
      ? allRows.filter((entry) => String(entry?.campaign_id) === String(campaign))
      : allRows

    res.json({
      data: filteredData,
      paging: { next: null },
    })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

initDatabase()

app.listen(port, devLoginEnabled ? 'localhost' : undefined, () => {
  console.log(`Big M Sales Tracker backend listening on http://localhost:${port}`)
})
