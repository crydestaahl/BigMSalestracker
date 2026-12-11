import { useEffect, useMemo, useState } from 'react'
import './App.css'

const FONT_LINK = 'https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800;900&display=swap'

const STORAGE_KEY = 'bigm-sales-tracker-keys'
const API_URL = '/api/events'
const META_AD_ACCOUNT_ID = '895257802003816'
const META_CAMPAIGN_ID = '120252730333910213'
const META_ACCOUNT_SINCE = '2024-01-01'
const META_UNTIL = new Date().toISOString().slice(0, 10)
const META_ACCOUNT_API_URL = `/api/meta?account=${META_AD_ACCOUNT_ID}&since=${META_ACCOUNT_SINCE}&until=${META_UNTIL}`

const fallbackPlatforms = [
  { name: 'Meta', amount: 0 },
  { name: 'Instagram', amount: 0 },
  { name: 'Google Ads', amount: 0 },
  { name: 'TikTok', amount: 0 },
]

const fallbackEvents = [
  {
    erc: 'R1A2B3C4',
    name: 'Sara Parkman + Småland',
    venue: 'Frimis',
    city: 'Stockholm',
    price: 395,
    soldQty: 18,
    revenue: 7100,
    capacity: 250,
    image:
      'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?auto=format&fit=crop&w=1600&h=1000&q=80',
    date: '2026-11-18T19:30:00+00:00',
  },
  {
    erc: 'D2E3F4G5',
    name: 'Dungen',
    venue: 'Frimis',
    city: 'Göteborg',
    price: 390,
    soldQty: 28,
    revenue: 10920,
    capacity: 320,
    image:
      'https://images.unsplash.com/photo-1516280440614-37939bbacd81?auto=format&fit=crop&w=1600&h=1000&q=80',
    date: '2026-11-20T20:00:00+00:00',
  },
  {
    erc: 'H6I7J8K9',
    name: 'Mikkey Dee spelar Motörhead + Linda Varg',
    venue: 'Saluhallen',
    city: 'Motala',
    price: 450,
    soldQty: 47,
    revenue: 21150,
    capacity: 800,
    image:
      'https://images.unsplash.com/photo-1501612780327-45045538702b?auto=format&fit=crop&w=1600&h=1000&q=80',
    date: '2027-02-05T19:00:00+00:00',
  },
]

const formatMoney = (value) =>
  new Intl.NumberFormat('sv-SE', {
    style: 'currency',
    currency: 'SEK',
    maximumFractionDigits: 0,
  }).format(Number(value || 0))

const formatInteger = (value) =>
  new Intl.NumberFormat('sv-SE', {
    maximumFractionDigits: 0,
  }).format(Number(value || 0))

const normalizeImageUrl = (url) => {
  if (!url || typeof url !== 'string') {
    return ''
  }

  return url
    .replace(/width=\d+/i, 'width=1600')
    .replace(/height=\d+/i, 'height=900')
    .replace(/fit=scale-down/i, 'fit=crop')
}

const normalizeEventData = (event, index = 0) => ({
  erc: event?.erc ?? fallbackEvents[index]?.erc ?? `evt-${index}`,
  name: event?.name ?? fallbackEvents[index]?.name ?? 'Evenemang',
  venue: event?.venue ?? fallbackEvents[index]?.venue ?? 'Ledig lokal',
  city: event?.city ?? fallbackEvents[index]?.city ?? 'Sverige',
  price: Number(event?.price || fallbackEvents[index]?.price || 0),
  soldQty: Number(event?.soldQty || 0),
  revenue: Number(event?.revenue || 0),
  capacity: Number(event?.capacity || fallbackEvents[index]?.capacity || 0),
  image: normalizeImageUrl(event?.image || fallbackEvents[index]?.image || ''),
  date: event?.date || fallbackEvents[index]?.date || new Date().toISOString(),
})

const getMetaPlatforms = (payload, campaignSpend = 0) => {
  const data = Array.isArray(payload?.data) ? payload.data : []
  const totalSpend = data.reduce((sum, entry) => sum + Number(entry?.spend || 0), 0)
  const effectiveSpend = Number.isFinite(campaignSpend) && campaignSpend > 0 ? campaignSpend : totalSpend

  return [
    { name: 'Meta', amount: effectiveSpend },
    { name: 'Instagram', amount: 0 },
    { name: 'Google Ads', amount: 0 },
    { name: 'TikTok', amount: 0 },
  ]
}

const getSavedKeys = () => {
  if (typeof window === 'undefined') {
    return []
  }

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    const parsed = JSON.parse(saved)
    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed.map((key) => String(key).trim()).filter(Boolean)
  } catch (error) {
    return []
  }
}

const normalizeMatchText = (value) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9åäö\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const EVENT_CAMPAIGN_OVERRIDES = [
  {
    match: (event) => /mikkey/i.test(event?.name || '') && /motala/i.test(event?.city || ''),
    campaignId: '120252730333910213',
  },
  {
    match: (event) => /dungen/i.test(event?.name || ''),
    campaignId: '120250332544770213',
  },
]

const resolveCampaignForEvent = (event, campaignData = []) => {
  if (!event) {
    return null
  }

  const override = EVENT_CAMPAIGN_OVERRIDES.find((entry) => entry.match(event))
  if (override) {
    const match = campaignData.find((campaign) => String(campaign.campaign_id) === String(override.campaignId))
    if (match) {
      return match
    }
  }

  return pickBestCampaignForEvent(event, campaignData)
}

const pickBestCampaignForEvent = (event, campaignData = []) => {
  if (!event || !Array.isArray(campaignData) || campaignData.length === 0) {
    return null
  }

  const eventName = normalizeMatchText(event.name)
  const eventCity = normalizeMatchText(event.city)
  const eventVenue = normalizeMatchText(event.venue)
  const eventDate = new Date(event.date)

  const ranked = campaignData
    .map((campaign) => {
      const campaignName = normalizeMatchText(campaign.campaign_name)
      const campaignStart = campaign.date_start ? new Date(campaign.date_start) : null
      const campaignStop = campaign.date_stop ? new Date(campaign.date_stop) : null

      const eventTokens = new Set(
        `${eventName} ${eventCity} ${eventVenue}`
          .split(' ')
          .filter((token) => token.length > 2),
      )
      const campaignTokens = new Set(
        `${campaignName}`
          .split(' ')
          .filter((token) => token.length > 2),
      )
      const overlap = [...eventTokens].filter((token) => campaignTokens.has(token)).length

      let score = 0
      score += overlap * 18

      if (campaignName.includes(eventName) || eventName.includes(campaignName)) {
        score += 50
      }

      if (eventCity && campaignName.includes(eventCity)) {
        score += 18
      }

      if (eventVenue && campaignName.includes(eventVenue)) {
        score += 10
      }

      if (!Number.isNaN(eventDate.getTime()) && campaignStart && campaignStop) {
        const dateOverlap = eventDate >= campaignStart && eventDate <= campaignStop
        if (dateOverlap) {
          score += 30
        }
      }

      return { campaign, score }
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)

  return ranked[0]?.campaign ?? null
}

function App() {
  useEffect(() => {
    const existing = document.querySelector('link[data-font-arimo]')
    if (existing) {
      return
    }

    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = FONT_LINK
    link.setAttribute('data-font-arimo', 'true')
    document.head.appendChild(link)
  }, [])

  const [events, setEvents] = useState(fallbackEvents)
  const [platforms, setPlatforms] = useState(fallbackPlatforms)
  const [metaAccountSpend, setMetaAccountSpend] = useState(0)
  const [metaCampaignSpend, setMetaCampaignSpend] = useState(0)
  const [metaCampaignData, setMetaCampaignData] = useState([])
  const [salesTrackerKeys, setSalesTrackerKeys] = useState(() => getSavedKeys())
  const [selectedKey, setSelectedKey] = useState('all')
  const [newKeyInput, setNewKeyInput] = useState('')
  const [selectedEventId, setSelectedEventId] = useState(fallbackEvents[2].erc)
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [authLoading, setAuthLoading] = useState(true)
  const [loginOptions, setLoginOptions] = useState({})
  const [devLoginStatus, setDevLoginStatus] = useState('idle')

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const response = await fetch('/api/me', { credentials: 'include' })
        const data = await response.json()
        setIsAuthenticated(Boolean(data?.authenticated))
        setLoginOptions({
          dev: Boolean(data?.devLoginAvailable),
          google: Boolean(data?.googleLoginAvailable),
        })
      } catch (error) {
        setIsAuthenticated(false)
      } finally {
        setAuthLoading(false)
      }
    }

    checkAuth()
  }, [])

  const logInForDevelopment = async () => {
    setDevLoginStatus('pending')

    try {
      const response = await fetch('/auth/dev', { method: 'POST', credentials: 'include' })
      if (!response.ok || !(await response.json()).authenticated) {
        setDevLoginStatus('error')
        return
      }

      setIsAuthenticated(true)
      setDevLoginStatus('idle')
    } catch {
      setDevLoginStatus('error')
    }
  }

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(salesTrackerKeys))
    }
  }, [salesTrackerKeys])

  const addSalesTrackerKey = () => {
    const nextKey = newKeyInput.trim()
    if (!nextKey || salesTrackerKeys.includes(nextKey)) {
      setNewKeyInput('')
      return
    }

    setSalesTrackerKeys((currentKeys) => [...new Set([...currentKeys, nextKey])])
    setSelectedKey(nextKey)
    setNewKeyInput('')
  }

  const removeSalesTrackerKey = (keyToRemove) => {
    if (!keyToRemove || keyToRemove === 'all') {
      return
    }

    setSalesTrackerKeys((currentKeys) => currentKeys.filter((key) => key !== keyToRemove))
    setSelectedKey('all')
  }

  const refreshData = async () => {
    setLoading(true)
    setSyncing(true)

    try {
      for (const key of salesTrackerKeys) {
        const syncResponse = await fetch('/api/events/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ salesTrackerKey: key }),
        })

        if (!syncResponse.ok) {
          throw new Error(`Kunde inte uppdatera evenemang från Tickster för nyckel ${key}`)
        }
      }

      const eventUrl = selectedKey === 'all' ? API_URL : `${API_URL}?key=${encodeURIComponent(selectedKey)}`
      const eventResponse = await fetch(eventUrl)
      const eventPayload = eventResponse.ok ? await eventResponse.json() : []
      const nextEvents = Array.isArray(eventPayload) && eventPayload.length > 0
        ? eventPayload.map(normalizeEventData)
        : fallbackEvents

      setEvents(nextEvents)
      if (nextEvents.length > 0) {
        setSelectedEventId(nextEvents[0].erc)
      }

      const accountResponse = await fetch(META_ACCOUNT_API_URL)
      const accountPayload = accountResponse.ok ? await accountResponse.json() : { data: [] }
      const nextMetaCampaignData = Array.isArray(accountPayload?.data) ? accountPayload.data : []

      const nextMetaAccountSpend = nextMetaCampaignData.reduce(
        (sum, entry) => sum + Number(entry?.spend || 0),
        0,
      )
      const nextMetaCampaignSpend = nextMetaCampaignData.reduce(
        (sum, entry) => sum + Number(entry?.campaign_id === META_CAMPAIGN_ID ? entry?.spend || 0 : 0),
        0,
      )

      setMetaAccountSpend(nextMetaAccountSpend)
      setMetaCampaignSpend(nextMetaCampaignSpend)
      setMetaCampaignData(nextMetaCampaignData)
      setPlatforms(getMetaPlatforms(accountPayload, nextMetaCampaignSpend))
    } catch (error) {
      setEvents(fallbackEvents)
      setPlatforms(fallbackPlatforms)
      setSelectedEventId(fallbackEvents[2].erc)
    } finally {
      setLoading(false)
      setSyncing(false)
    }
  }

  useEffect(() => {
    if (!isAuthenticated || authLoading) {
      return
    }

    refreshData()
  }, [selectedKey, isAuthenticated, authLoading])

  const selectedEvent =
    events.find((event) => event.erc === selectedEventId) ?? events[0] ?? fallbackEvents[0]

  const selectedCampaignMatch = useMemo(
    () => resolveCampaignForEvent(selectedEvent, metaCampaignData),
    [metaCampaignData, selectedEvent],
  )

  const isLikelyGenericMetaStartDate = (value) => {
    if (!value) {
      return true
    }

    const normalized = String(value).trim()
    return normalized === '2024-01-01' || normalized === '2025-01-01'
  }

  const campaignStartDate = selectedCampaignMatch?.date_start && !isLikelyGenericMetaStartDate(selectedCampaignMatch.date_start)
    ? new Date(selectedCampaignMatch.date_start).toLocaleDateString('sv-SE', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null

  const activeMetaSpend = useMemo(() => {
    if (selectedCampaignMatch) {
      return Number(selectedCampaignMatch.spend || 0)
    }

    const title = (selectedEvent?.name || '').toLowerCase()
    if (title.includes('mikkey') || title.includes('motala')) {
      return metaCampaignSpend
    }

    return metaAccountSpend
  }, [metaAccountSpend, metaCampaignSpend, selectedCampaignMatch, selectedEvent])

  const adSpendPerTicket = useMemo(() => {
    const tickets = Number(selectedEvent?.soldQty || 0)
    if (!tickets) {
      return 0
    }

    return Number(activeMetaSpend || 0) / tickets
  }, [activeMetaSpend, selectedEvent])

  const visibleEventAdSpend = useMemo(() => {
    return events.reduce((sum, event) => {
      const matchedCampaign = resolveCampaignForEvent(event, metaCampaignData)
      return sum + Number(matchedCampaign?.spend || 0)
    }, 0)
  }, [events, metaCampaignData])

  const summary = useMemo(() => {
    const totalRevenue = events.reduce((sum, event) => sum + Number(event.revenue || 0), 0)
    const totalTickets = events.reduce((sum, event) => sum + Number(event.soldQty || 0), 0)
    const totalAdSpend = visibleEventAdSpend

    return {
      totalRevenue,
      totalTickets,
      totalEvents: events.length,
      totalAdSpend,
    }
  }, [events, visibleEventAdSpend])

  if (authLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', fontFamily: 'Montserrat, sans-serif' }}>
        <p>Kontrollerar inloggning...</p>
      </div>
    )
  }

  if (!isAuthenticated) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#f3f4f3', fontFamily: 'Montserrat, sans-serif' }}>
        <div style={{ background: '#fff', borderRadius: 20, padding: 32, boxShadow: '0 14px 40px rgba(0,0,0,0.08)', textAlign: 'center', maxWidth: 420 }}>
          <h1 style={{ marginBottom: 12 }}>Big M Productions</h1>
          <p style={{ marginBottom: 24, color: '#4b5563' }}>
            {loginOptions.dev || loginOptions.google
              ? 'Logga in för att se dashboarden.'
              : 'Ingen inloggningsmetod är tillgänglig.'}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 12 }}>
            {loginOptions.google && (
              <a
                href="/auth/google"
                style={{
                  display: 'inline-block',
                  background: '#1f6f38',
                  color: '#fff',
                  padding: '12px 20px',
                  borderRadius: 10,
                  textDecoration: 'none',
                  fontWeight: 600,
                }}
              >
                Logga in med Google
              </a>
            )}
            {loginOptions.dev && (
              <button
                className="primary-button"
                type="button"
                onClick={logInForDevelopment}
                disabled={devLoginStatus === 'pending'}
              >
                {devLoginStatus === 'pending' ? 'Loggar in…' : 'Fortsätt i utvecklingsläge'}
              </button>
            )}
          </div>
          {devLoginStatus === 'error' && <p role="alert">Det gick inte att logga in. Försök igen.</p>}
        </div>
      </div>
    )
  }

  return (
    <div className="dashboard-shell">
      <header className="topbar">
        <h1>Big M Productions</h1>
      </header>

      <section className="toolbar" aria-label="Nycklar">
        <div className="key-group">
          {['all', ...salesTrackerKeys].map((key) => (
            <div key={key} className="key-chip-wrap">
              <button
                type="button"
                className={`key-pill ${selectedKey === key ? 'active' : ''}`}
                onClick={() => setSelectedKey(key)}
              >
                {key === 'all' ? 'Alla' : key}
              </button>
              {key !== 'all' && (
                <button
                  type="button"
                  className="key-remove"
                  aria-label={`Ta bort nyckel ${key}`}
                  onClick={() => removeSalesTrackerKey(key)}
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="action-group">
          <input
            type="text"
            value={newKeyInput}
            onChange={(event) => setNewKeyInput(event.target.value)}
            placeholder="Ny Tickster-nyckel"
            className="key-input"
          />
          <button type="button" className="primary-button" onClick={addSalesTrackerKey}>
            Lägg till
          </button>
        </div>
      </section>

      <section className="stats-grid" aria-label="Översikt">
        <div className="stat-card">
          <span>Omsättning</span>
          <strong>{loading ? '...' : formatMoney(summary.totalRevenue)}</strong>
        </div>
        <div className="stat-card">
          <span>Biljetter</span>
          <strong>{loading ? '...' : formatInteger(summary.totalTickets)}</strong>
        </div>
        <div className="stat-card">
          <span>Evenemang</span>
          <strong>{loading ? '...' : formatInteger(summary.totalEvents)}</strong>
        </div>
        <div className="stat-card">
          <span>Ad spend</span>
          <strong>{loading ? '...' : formatMoney(summary.totalAdSpend)}</strong>
        </div>
      </section>

      <section className="event-section">
        <h2>Evenemang</h2>

        <div className="event-grid">
          {events.map((event) => (
            <article
              key={event.erc}
              className={`event-card ${selectedEvent?.erc === event.erc ? 'selected' : ''}`}
              onClick={() => setSelectedEventId(event.erc)}
            >
              <img src={event.image} alt={event.name} />
              <div className="card-text">
                <h3>{event.name}</h3>
                <div className="card-meta">
                  <div className="card-meta-text">
                    <span>{event.venue}</span>
                    <span>
                      {new Date(event.date).toLocaleDateString('sv-SE', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                  <span className="card-revenue">{formatMoney(event.revenue)}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="detail-panel">
        <div className="detail-header">
          <h3>{selectedEvent.name}</h3>
        </div>

        <div className="detail-grid">
          <div className="detail-item">
            <span className="label">Nyckel</span>
            <strong>{selectedKey === 'all' ? 'Alla' : selectedKey}</strong>
          </div>
          <div className="detail-item">
            <span className="label">Plats</span>
            <strong>{selectedEvent.venue}</strong>
          </div>
          <div className="detail-item">
            <span className="label">Datum</span>
            <strong>
              {new Date(selectedEvent.date).toLocaleDateString('sv-SE', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </strong>
          </div>
          <div className="detail-item">
            <span className="label">Omsättning</span>
            <strong>{formatMoney(selectedEvent.revenue)}</strong>
          </div>
          <div className="detail-item">
            <span className="label">Biljetter</span>
            <strong>{formatInteger(selectedEvent.soldQty)}</strong>
          </div>
          <div className="detail-item">
            <span className="label">Ad spend</span>
            <strong>{formatMoney(activeMetaSpend)}</strong>
          </div>
          <div className="detail-item">
            <span className="label">Ad spend / biljett</span>
            <strong>{formatMoney(adSpendPerTicket)}</strong>
          </div>
          {campaignStartDate && (
            <div className="detail-item">
              <span className="label">Kampanj start</span>
              <strong>{campaignStartDate}</strong>
            </div>
          )}
          {platforms.some((platform) => Number(platform.amount || 0) > 0 || (platform.name === 'Meta' && Number(activeMetaSpend || 0) > 0)) && (
            <div className="detail-item detail-item-wide">
              <span className="label">Plattformar</span>
              <div className="platform-breakdown">
                {platforms.map((platform) => (
                  <div key={platform.name} className="platform-row">
                    <span>{platform.name}</span>
                    <strong>{formatMoney(platform.name === 'Meta' ? activeMetaSpend : platform.amount)}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="detail-item">
            <span className="label">Kapacitet</span>
            <strong>{formatInteger(selectedEvent.capacity)}</strong>
          </div>
        </div>
      </section>
    </div>
  )
}

export default App
