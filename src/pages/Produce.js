import React, { useCallback, useEffect, useState } from 'react'
import { Link, useHistory } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { useAuth } from '../context/AuthContext'
import { apiRequest } from '../utils/api'
import { useCart } from '../context/CartContext'
import FavoriteButton from '../components/FavoriteButton'
import { getQuantityStep, normalizeQuantity } from '../utils/quantity'

const UNITS = ['kg', 'g', 'bag', 'crate', 'bunch', 'piece', 'litre', 'tray']
const emptyForm = { name: '', category: '', description: '', specifications: '', sellingPrice: '', quantity: '', unit: 'kg', imageUrl: '', imagePublicId: '', isPublished: false, imageFile: null, imagePreview: '' }

function Produce() {
  const { user } = useAuth()
  if (!user || user?.role === 'Customer') return <CustomerProduce />
  return <AdminProduce />
}

function StockBadge({ item }) {
  const quantity = Number(item.quantityAvailable ?? item.quantity ?? 0)
  const low = Number(item.lowStockThreshold || 10)
  const label = quantity <= 0 ? 'Out of stock' : quantity <= low ? 'Low stock' : 'In stock'
  const style = quantity <= 0 ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200' : quantity <= low ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200' : 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200'
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${style}`}>{label}</span>
}

function ProductImage({ item, className = '' }) {
  return item.imageUrl ? <img src={item.imageUrl} alt={item.name} loading="lazy" decoding="async" className={`w-full object-cover ${className}`} /> : <div className={`flex w-full items-center justify-center bg-primary-50 text-sm text-gray-500 dark:bg-gray-700 dark:text-gray-300 ${className}`} role="img" aria-label={`${item.name} image unavailable`}>Image unavailable</div>
}

function CustomerProduce() {
  const { user } = useAuth()
  const history = useHistory()
  const { addItem } = useCart()
  const [items, setItems] = useState([])
  const [categories, setCategories] = useState([])
  const [category, setCategory] = useState('ALL')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cartMessage, setCartMessage] = useState('')
  const [quantities, setQuantities] = useState({})
  const [selected, setSelected] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)

  const loadProduce = useCallback(async () => {
    if (document.visibilityState === 'hidden') return
    setLoading(true)
    try {
      const params = new URLSearchParams({ limit: '24', page: String(page) })
      if (category !== 'ALL') params.set('category', category)
      if (search.trim()) params.set('search', search.trim())
      const [result, categoryResult] = await Promise.all([
        apiRequest(`/produce?${params.toString()}`, { noCache: true }),
        apiRequest('/produce/categories'),
      ])
      setItems(result || [])
      setCategories(categoryResult || [])
      setHasMore((result || []).length === 24)
      setError('')
    } catch (requestError) { setError(requestError.message) } finally { setLoading(false) }
  }, [page, category, search])

  useEffect(() => {
    loadProduce()
    const onFocus = () => loadProduce()
    const onVisibilityChange = () => { if (document.visibilityState === 'visible') loadProduce() }
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible') loadProduce() }, 45000)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.clearInterval(interval)
    }
  }, [loadProduce, reloadKey])

  const addToCart = async (item) => {
    const stock = Number(item.quantityAvailable || 0)
    if (stock <= 0) return
    const quantity = normalizeQuantity(quantities[item.id] || Math.min(1, stock), item.unit, stock)
    if (!user) {
      history.push('/login', { from: { pathname: '/app/cart' }, pendingCartItem: { produceId: item.id, quantity } })
      return
    }
    const result = await addItem({ ...item, quantity: stock, image: item.imageUrl }, quantity)
    setCartMessage(result.success ? `${item.name} added to cart.` : result.error)
  }

  return <>
    <PageTitle>Fresh Farm Produce</PageTitle>
    <p className="mb-5 text-sm text-gray-600 dark:text-gray-400">Browse published farm produce, view specifications, and check current availability.</p>
    <div className="mb-5 grid gap-3 sm:grid-cols-2">
      <label className="sr-only" htmlFor="produce-search">Search produce</label>
      <input id="produce-search" className="dkut-field px-3 py-2 text-sm" value={search} placeholder="Search produce" onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
      <label className="sr-only" htmlFor="produce-category">Filter by category</label>
      <select id="produce-category" className="dkut-field px-3 py-2 text-sm" value={category} onChange={(event) => { setCategory(event.target.value); setPage(1) }}><option value="ALL">All categories</option>{categories.map((item) => <option key={item} value={item}>{item}</option>)}</select>
    </div>
    {cartMessage && <p className="mb-4 text-sm text-primary-700 dark:text-primary-300" role="status">{cartMessage}</p>}
    {error && <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200" role="alert">{error} <button type="button" className="ml-2 font-bold underline" onClick={() => setReloadKey((value) => value + 1)}>Retry</button></div>}
    {loading ? <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4" role="status" aria-label="Loading produce">{[1, 2, 3, 4].map((n) => <div key={n} className="h-64 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-700" />)}</div> : items.length === 0 ? <div className="dkut-empty">No published produce found.</div> : <div className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
      {items.map((item) => {
        const stock = Number(item.quantityAvailable || 0)
        return <article key={item.id} className="dkut-panel min-w-0 overflow-hidden">
          <button type="button" className="block w-full text-left" onClick={() => setSelected(item)} aria-label={`View details for ${item.name}`}><ProductImage item={item} className="aspect-[4/3] max-h-48" /></button>
          <div className="min-w-0 p-3 sm:p-4">
            <div className="flex items-start justify-between gap-2"><h2 className="min-w-0 truncate font-bold text-gray-900 dark:text-gray-100">{item.name}</h2><StockBadge item={item} /></div>
            <p className="mt-1 text-xs text-gray-500">{item.category}</p>
            <p className="mt-2 line-clamp-2 text-xs text-gray-600 dark:text-gray-300">{item.specifications || item.description || 'Farm fresh produce.'}</p>
            <p className="mt-2 text-sm font-bold text-primary-800 dark:text-primary-200">KES {Number(item.sellingPrice).toLocaleString('en-KE')} / {item.unit}</p>
            <p className="mt-1 text-xs text-gray-500">Available: {stock} {item.unit}</p>
            <div className="mt-3 flex items-center gap-2"><label className="sr-only" htmlFor={`quantity-${item.id}`}>Quantity of {item.name}</label><input id={`quantity-${item.id}`} type="number" min={getQuantityStep(item.unit)} max={stock} step={getQuantityStep(item.unit)} value={quantities[item.id] || Math.min(1, stock || 1)} disabled={stock <= 0} onChange={(event) => setQuantities((current) => ({ ...current, [item.id]: normalizeQuantity(event.target.value, item.unit, stock || 1) }))} className="dkut-field w-16 px-2 py-2 text-center text-sm" /><button type="button" disabled={stock <= 0} onClick={() => addToCart(item)} className="min-w-0 flex-1 rounded-lg bg-primary-700 px-2 py-2 text-xs font-bold text-white hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-50">{stock <= 0 ? 'Out of stock' : 'Add to cart'}</button></div>
            <FavoriteButton produceId={item.id} name={item.name} />
          </div>
        </article>
      })}
    </div>}
    {!loading && (page > 1 || hasMore) && <div className="mt-5 flex items-center justify-between"><button type="button" className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><span className="text-sm text-gray-500">Page {page}</span><button type="button" className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" disabled={!hasMore} onClick={() => setPage((value) => value + 1)}>Next</button></div>}
    <Link className="mt-8 inline-block text-sm font-semibold text-green-700 hover:underline dark:text-green-300" to="/app/casual-jobs">View casual job opportunities</Link>
    {selected && <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/60 p-3" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null) }}><section className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-gray-800" role="dialog" aria-modal="true" aria-labelledby="produce-detail-title"><div className="flex items-start justify-between gap-3"><h2 id="produce-detail-title" className="text-xl font-bold">{selected.name}</h2><button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => setSelected(null)}>Close</button></div><ProductImage item={selected} className="mt-4 aspect-[4/3] max-h-72 rounded-lg" /><p className="mt-4 text-sm text-gray-600 dark:text-gray-300">{selected.description}</p><h3 className="mt-4 font-bold">Specifications</h3><p className="mt-1 whitespace-pre-wrap text-sm text-gray-600 dark:text-gray-300">{selected.specifications || 'No additional specifications provided.'}</p><div className="mt-4 flex flex-wrap items-center justify-between gap-3"><StockBadge item={selected} /><strong className="text-primary-800 dark:text-primary-200">KES {Number(selected.sellingPrice).toLocaleString('en-KE')} / {selected.unit}</strong></div><button type="button" className="mt-4 rounded-lg bg-primary-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={Number(selected.quantityAvailable) <= 0} onClick={() => addToCart(selected)}>Add to cart</button></section></div>}
  </>
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const source = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      const scale = Math.min(1, 1000 / image.width)
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(image.width * scale)
      canvas.height = Math.round(image.height * scale)
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(source)
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Unable to compress this image')), file.type, 0.85)
    }
    image.onerror = () => { URL.revokeObjectURL(source); reject(new Error('Unable to read this image')) }
    image.src = source
  })
}

function AdminProduce() {
  const [items, setItems] = useState([])
  const [categories, setCategories] = useState([])
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('ALL')
  const [status, setStatus] = useState('ALL')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [editing, setEditing] = useState(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const limit = 12

  const loadAdminProduce = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit), search: search.trim(), category, status })
    setLoading(true)
    try {
      const result = await apiRequest(`/produce/admin?${params.toString()}`, { noCache: true })
      setItems(result.items || [])
      setCategories(result.categories || [])
      setTotal(Number(result.total || 0))
      setError('')
    } catch (requestError) { setError(requestError.message) } finally { setLoading(false) }
  }, [page, search, category, status])

  useEffect(() => { loadAdminProduce() }, [loadAdminProduce, reloadKey])

  const openForm = (item) => {
    setEditorOpen(true)
    setEditing(item || null)
    setForm(item ? {
      ...emptyForm,
      name: item.name || '', category: item.category || '', description: item.description || '', specifications: item.specifications || '',
      sellingPrice: String(item.sellingPrice ?? ''), quantity: String(item.quantityAvailable ?? 0), unit: item.unit || 'kg',
      imageUrl: item.imageUrl || '', imagePublicId: item.imagePublicId || '', isPublished: item.isPublished !== false,
      imagePreview: item.imageUrl || '',
    } : { ...emptyForm })
    setFormError('')
  }

  const selectCategory = (value) => {
    if (value !== '__add_category__') {
      setForm((current) => ({ ...current, category: value }))
      return
    }
    const newCategory = window.prompt('New produce category')?.trim()
    if (!newCategory) return
    setCategories((current) => current.includes(newCategory) ? current : [...current, newCategory].sort())
    setForm((current) => ({ ...current, category: newCategory }))
  }

  const validate = () => {
    if (form.name.trim().length < 2 || form.name.trim().length > 80) return 'Name must be between 2 and 80 characters.'
    if (!form.category) return 'Choose a category.'
    if (!form.description.trim() && !form.specifications.trim()) return 'Description or specifications is required.'
    const price = Number(form.sellingPrice)
    if (!Number.isFinite(price) || price <= 0 || Math.abs(price * 100 - Math.round(price * 100)) > 1e-8) return 'Price must be positive with no more than 2 decimal places.'
    const quantity = Number(form.quantity)
    if (!Number.isFinite(quantity) || quantity < 0) return 'Available quantity must be zero or more.'
    if (!form.unit) return 'Choose a unit.'
    if (!editing && !form.imageFile) return 'Upload an image for this produce.'
    return ''
  }

  const selectImage = (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setFormError('Choose a JPG, PNG or WebP image.'); event.target.value = ''; return }
    if (file.size > 3 * 1024 * 1024) { setFormError('Image must be 3 MB or smaller.'); event.target.value = ''; return }
    setForm((current) => ({ ...current, imageFile: file, imagePreview: URL.createObjectURL(file) }))
    setFormError('')
    event.target.value = ''
  }

  const save = async () => {
    const validationError = validate()
    if (validationError) { setFormError(validationError); return }
    setSaving(true)
    setFormError('')
    try {
      let imageUrl = form.imageUrl
      let imagePublicId = form.imagePublicId
      if (form.imageFile) {
        const compressed = await compressImage(form.imageFile)
        const body = new FormData()
        body.append('image', compressed, form.imageFile.name.replace(/\.[^.]+$/, '.jpg'))
        const upload = await apiRequest('/produce/image-upload', { method: 'POST', body })
        imageUrl = upload.imageUrl
        imagePublicId = upload.imagePublicId
      }
      const payload = {
        name: form.name.trim(), category: form.category, description: form.description.trim(), specifications: form.specifications.trim(),
        sellingPrice: Number(form.sellingPrice), unit: form.unit, quantity: Number(form.quantity), imageUrl, imagePublicId, isPublished: form.isPublished,
      }
      const result = editing
        ? await apiRequest(`/produce/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : await apiRequest('/produce', { method: 'POST', body: JSON.stringify(payload) })
      setSuccess(result.message || 'Produce saved.')
      setEditing(null)
      setEditorOpen(false)
      setReloadKey((value) => value + 1)
    } catch (requestError) { setFormError(requestError.message) } finally { setSaving(false) }
  }

  const togglePublished = async (item) => {
    const nextPublished = item.isPublished === false
    setError('')
    try {
      const result = await apiRequest(`/produce/${item.id}/publish`, { method: 'PATCH', body: JSON.stringify({ isPublished: nextPublished }) })
      setSuccess(result.message)
      setReloadKey((value) => value + 1)
    } catch (requestError) { setError(requestError.message) }
  }

  const remove = async (item) => {
    if (!window.confirm(`Delete ${item.name}? The image will also be removed from Cloudinary.`)) return
    try {
      await apiRequest(`/produce/${item.id}`, { method: 'DELETE' })
      setSuccess(`${item.name} deleted.`)
      setReloadKey((value) => value + 1)
    } catch (requestError) { setError(requestError.message) }
  }

  const pageCount = Math.max(1, Math.ceil(total / limit))

  return <>
    <PageTitle>Produce Management</PageTitle>
    {success && <div className="mb-4 rounded-lg bg-green-600 px-4 py-3 text-sm text-white" role="status">{success}</div>}
    {error && <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200" role="alert">{error} <button type="button" className="ml-2 font-bold underline" onClick={() => setReloadKey((value) => value + 1)}>Retry</button></div>}
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-gray-600 dark:text-gray-300">Published produce appears in the customer shop and dashboard.</p><button type="button" className="rounded-lg bg-primary-700 px-4 py-2 text-sm font-bold text-white" onClick={() => openForm(null)}>Add produce</button></div>
    <div className="mb-5 grid gap-3 sm:grid-cols-3"><label className="sr-only" htmlFor="admin-produce-search">Search produce</label><input id="admin-produce-search" className="dkut-field px-3 py-2 text-sm" placeholder="Search produce" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} /><label className="sr-only" htmlFor="admin-produce-category">Filter by category</label><select id="admin-produce-category" className="dkut-field px-3 py-2 text-sm" value={category} onChange={(event) => { setCategory(event.target.value); setPage(1) }}><option value="ALL">All categories</option>{categories.map((value) => <option key={value} value={value}>{value}</option>)}</select><label className="sr-only" htmlFor="admin-produce-status">Filter by status</label><select id="admin-produce-status" className="dkut-field px-3 py-2 text-sm" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}><option value="ALL">All statuses</option><option value="PUBLISHED">Published</option><option value="DRAFT">Draft / unpublished</option><option value="OUT_OF_STOCK">Out of stock</option></select></div>
    {loading ? <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4" role="status" aria-label="Loading produce">{[1, 2, 3, 4].map((n) => <div key={n} className="h-56 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-700" />)}</div> : items.length === 0 ? <div className="dkut-empty">No produce found. Add your first produce item.</div> : <div className="mb-5 grid min-w-0 grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">{items.map((item) => <article key={item.id} className="dkut-panel min-w-0 overflow-hidden"><ProductImage item={item} className="aspect-[4/3] max-h-40" /><div className="min-w-0 p-3 sm:p-4"><h2 className="truncate font-bold text-gray-900 dark:text-gray-100" title={item.name}>{item.name}</h2><p className="mt-1 truncate text-xs text-gray-500">{item.category}</p><p className="mt-2 text-sm font-bold text-primary-800 dark:text-primary-200">KES {Number(item.sellingPrice).toLocaleString('en-KE')} / {item.unit}</p><p className="mt-1 text-xs text-gray-500">Stock: {item.quantityAvailable} {item.unit}</p><div className="mt-2 flex flex-wrap gap-2">{item.isPublished === false ? <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-bold text-gray-700 dark:bg-gray-700 dark:text-gray-200">Draft</span> : <span className="rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-800 dark:bg-green-900/40 dark:text-green-200">Published</span>}<StockBadge item={item} /></div><div className="mt-3 flex flex-wrap gap-2 border-t border-gray-100 pt-3 dark:border-gray-700"><button type="button" className="rounded border px-2 py-1 text-xs font-semibold" onClick={() => openForm(item)}>Edit</button><button type="button" className="rounded border px-2 py-1 text-xs font-semibold" onClick={() => togglePublished(item)}>{item.isPublished === false ? 'Publish' : 'Unpublish'}</button><button type="button" className="ml-auto rounded border border-red-300 px-2 py-1 text-xs font-semibold text-red-700 dark:border-red-800 dark:text-red-300" onClick={() => remove(item)}>Delete</button></div></div></article>)}</div>}
    {!loading && total > limit && <div className="mb-6 flex items-center justify-between"><button type="button" className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span className="text-sm text-gray-500">Page {page} of {pageCount} · {total} items</span><button type="button" className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)}>Next</button></div>}
    <ProduceEditor open={editorOpen} form={form} editing={editing} categories={categories} formError={formError} saving={saving} onChange={setForm} onSelectCategory={selectCategory} onChooseImage={selectImage} onClose={() => { setEditorOpen(false); setEditing(null) }} onSave={save} />
  </>
}

function ProduceEditor({ open, form, editing, categories, formError, saving, onChange, onSelectCategory, onChooseImage, onClose, onSave }) {
  if (!open) return null
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/60 p-3" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-gray-800" role="dialog" aria-modal="true" aria-labelledby="produce-editor-title"><div className="flex items-center justify-between gap-3"><h2 id="produce-editor-title" className="text-xl font-bold">{editing ? 'Edit produce' : 'Add produce'}</h2><button type="button" className="rounded border px-3 py-1 text-sm" onClick={onClose}>Close</button></div><div className="mt-4 grid gap-3 sm:grid-cols-2">
    <label className="text-sm font-semibold">Produce name<input className="dkut-field mt-1 w-full px-3 py-2 font-normal" maxLength="80" value={form.name} onChange={(event) => onChange((current) => ({ ...current, name: event.target.value }))} /></label>
    <label className="text-sm font-semibold">Category<select className="dkut-field mt-1 w-full px-3 py-2 font-normal" value={form.category} onChange={(event) => onSelectCategory(event.target.value)}><option value="">Select category</option>{categories.map((value) => <option key={value} value={value}>{value}</option>)}<option value="__add_category__">Add a new category...</option></select></label>
    <label className="text-sm font-semibold sm:col-span-2">Description<textarea rows="3" className="dkut-field mt-1 w-full px-3 py-2 font-normal" value={form.description} onChange={(event) => onChange((current) => ({ ...current, description: event.target.value }))} /></label>
    <label className="text-sm font-semibold sm:col-span-2">Specifications<textarea rows="3" placeholder="Grade, origin/farm, harvest date, packaging…" className="dkut-field mt-1 w-full px-3 py-2 font-normal" value={form.specifications} onChange={(event) => onChange((current) => ({ ...current, specifications: event.target.value }))} /></label>
    <label className="text-sm font-semibold">Price (KES)<input type="number" min="0.01" step="0.01" className="dkut-field mt-1 w-full px-3 py-2 font-normal" value={form.sellingPrice} onChange={(event) => onChange((current) => ({ ...current, sellingPrice: event.target.value }))} /></label>
    <label className="text-sm font-semibold">Available quantity<input type="number" min="0" step={getQuantityStep(form.unit)} className="dkut-field mt-1 w-full px-3 py-2 font-normal" value={form.quantity} onChange={(event) => onChange((current) => ({ ...current, quantity: event.target.value }))} /></label>
    <label className="text-sm font-semibold">Unit<select className="dkut-field mt-1 w-full px-3 py-2 font-normal" value={form.unit} onChange={(event) => onChange((current) => ({ ...current, unit: event.target.value }))}>{UNITS.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
    <label className="flex items-center gap-2 pt-6 text-sm font-semibold"><input type="checkbox" checked={form.isPublished} onChange={(event) => onChange((current) => ({ ...current, isPublished: event.target.checked }))} />Publish now</label>
    <label className="text-sm font-semibold sm:col-span-2">Produce image (JPG, PNG or WebP; up to 3 MB)<input type="file" accept="image/jpeg,image/png,image/webp" className="dkut-field mt-1 block w-full px-3 py-2 font-normal" onChange={onChooseImage} />{form.imagePreview && <img src={form.imagePreview} alt="Preview" className="mt-3 h-32 w-48 rounded-lg object-cover" />}</label>
  </div>{formError && <p className="mt-3 text-sm text-red-700 dark:text-red-300" role="alert">{formError}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" className="rounded-lg border px-4 py-2 text-sm" onClick={onClose}>Cancel</button><button type="button" disabled={saving} className="rounded-lg bg-primary-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" onClick={onSave}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Create produce'}</button></div></section></div>
}

export default Produce
