import React, { useEffect, useRef, useState } from 'react'
import { Link, useHistory, useLocation } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { useCart } from '../context/CartContext'
import { apiRequest } from '../utils/api'
import { getProduceImage } from '../utils/produceImages'
import { useAuth } from '../context/AuthContext'

function money(value) {
  return `KES ${Number(value || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export default function Cart() {
  const history = useHistory()
  const location = useLocation()
  const { user } = useAuth()
  const { items, updateQuantity, removeItem, clearCart } = useCart()
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('CASH_ON_DELIVERY')
  const [error, setError] = useState(location.state?.loginActionError || '')
  const [isCheckingOut, setIsCheckingOut] = useState(false)
  const checkoutStorageKey = `dkut_mpesa_checkout_${user?.id || 'guest'}`
  const [activeOrder, setActiveOrder] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(checkoutStorageKey) || 'null') } catch (error) {
      console.error('Unable to restore the pending checkout:', error)
      return null
    }
  })
  const [paymentMessage, setPaymentMessage] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('PENDING')
  const [isStartingPayment, setIsStartingPayment] = useState(false)
  const [deliveryFee, setDeliveryFee] = useState(0)
  const [isDeliveryFeeLoading, setIsDeliveryFeeLoading] = useState(true)
  const [deliveryFeeError, setDeliveryFeeError] = useState('')
  const pollingRef = useRef(false)
  const subtotal = items.reduce((sum, item) => sum + Number(item.unitPrice || 0) * Number(item.quantity || 0), 0)
  const total = subtotal + Number(deliveryFee || 0)

  useEffect(() => {
    let active = true
    apiRequest('/users/farm-settings')
      .then((settings) => { if (active) setDeliveryFee(Number(settings.deliveryFee || 0)) })
      .catch((requestError) => {
        if (active) {
          setDeliveryFeeError(requestError.message)
          console.error('Unable to load current delivery fee:', requestError)
        }
      })
      .finally(() => { if (active) setIsDeliveryFeeLoading(false) })
    return () => { active = false }
  }, [])

  const startMpesaPayment = async (order) => {
    setError('')
    if (!/^\+?254[17]\d{8}$/.test(phoneNumber.replace(/\s/g, ''))) {
      setError('Enter a valid M-Pesa number, such as +254712345678.')
      return
    }
    setIsStartingPayment(true)
    try {
      const response = await apiRequest(`/payments/orders/${order.orderId}`, {
        method: 'POST',
        body: JSON.stringify({ phoneNumber }),
      })
      setPaymentMessage(response.message)
      setPaymentStatus('PENDING')
      sessionStorage.setItem(checkoutStorageKey, JSON.stringify({
        orderId: order.orderId, totalAmount: order.totalAmount, deliveryFee: order.deliveryFee,
        paymentMethod: 'MPESA', items: order.items,
      }))
    } catch (requestError) {
      setError(requestError.message)
      setPaymentStatus('FAILED')
      setPaymentMessage(requestError.message)
    } finally {
      setIsStartingPayment(false)
    }
  }

  useEffect(() => {
    if (!activeOrder || activeOrder.paymentMethod !== 'MPESA' || ['SUCCESS', 'FAILED'].includes(paymentStatus)) return undefined
    let active = true
    const poll = async () => {
      if (!active || pollingRef.current || document.visibilityState === 'hidden') return
      pollingRef.current = true
      try {
        const status = await apiRequest(`/payments/orders/${activeOrder.orderId}/status`)
        if (!active) return
        const confirmed = ['PAID', 'SUCCESS'].includes(String(status.paymentStatus || '').toUpperCase()) ||
          ['CONFIRMED', 'PROCESSING', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(String(status.orderStatus || '').toUpperCase())
        if (confirmed) {
          setPaymentStatus('SUCCESS')
          setPaymentMessage('Payment received and your order is confirmed.')
          await clearCart()
          sessionStorage.removeItem(checkoutStorageKey)
        } else if (String(status.payment?.status || '').toUpperCase() === 'FAILED') {
          setPaymentStatus('FAILED')
          setPaymentMessage(status.payment.providerResultDescription || 'Payment was not completed. You can try again.')
        }
      } catch (requestError) {
        if (active) console.error('Unable to check M-Pesa payment status:', requestError)
      } finally {
        pollingRef.current = false
      }
    }
    const timer = window.setInterval(poll, 4000)
    const onFocus = () => { if (document.visibilityState === 'visible') poll() }
    window.addEventListener('focus', onFocus)
    poll()
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [activeOrder, paymentStatus, clearCart, checkoutStorageKey])

  const checkout = async () => {
    setError('')
    if (!deliveryAddress.trim()) return setError('Delivery address is required')
    if (paymentMethod === 'MPESA' && !/^\+?254[17]\d{8}$/.test(phoneNumber.replace(/\s/g, ''))) {
      return setError('Enter a valid M-Pesa number such as +254712345678')
    }
    setIsCheckingOut(true)
    try {
      const order = await apiRequest('/orders/checkout', {
        method: 'POST',
        body: JSON.stringify({ deliveryAddress, phoneNumber, paymentMethod }),
      })
      const orderForPayment = { ...order, paymentMethod, deliveryFee: order.deliveryFee ?? deliveryFee, items: items.map((item) => ({ ...item })), deliveryAddress, phoneNumber }
      setActiveOrder(orderForPayment)
      setPaymentStatus('PENDING')
      if (paymentMethod === 'MPESA') {
        sessionStorage.setItem(checkoutStorageKey, JSON.stringify({
          orderId: orderForPayment.orderId, totalAmount: orderForPayment.totalAmount,
          deliveryFee: orderForPayment.deliveryFee, paymentMethod: 'MPESA', items: orderForPayment.items,
        }))
        await startMpesaPayment(orderForPayment)
        return
      }
      await clearCart()
      history.push('/app/orders', { confirmation: `Order #${order.orderId} has been placed. Total to pay: ${money(order.totalAmount)}.` })
    } catch (requestError) {
      console.error('Checkout failed:', requestError)
      setError(requestError.message)
    } finally {
      setIsCheckingOut(false)
    }
  }

  if (activeOrder && activeOrder.paymentMethod === 'MPESA') {
    return (
      <>
        <PageTitle>M-Pesa checkout</PageTitle>
        <section className="farm-checkout-status">
          <span className={`farm-payment-indicator${paymentStatus === 'SUCCESS' ? ' is-success' : paymentStatus === 'FAILED' ? ' is-failed' : ''}`} aria-hidden="true">
            {paymentStatus === 'SUCCESS' ? '✓' : paymentStatus === 'FAILED' ? '!' : '…'}
          </span>
          <p className="farm-eyebrow">{paymentStatus === 'SUCCESS' ? 'Payment complete' : paymentStatus === 'FAILED' ? 'Payment not completed' : 'Waiting for payment'}</p>
          <h2>{paymentMessage || 'Check your phone for the M-Pesa prompt'}</h2>
          <p>Order #{activeOrder.orderId}</p>
          <strong>Total to pay: {money(activeOrder.totalAmount)}</strong>
          {paymentStatus !== 'SUCCESS' && (
            <label className="farm-checkout-phone">M-Pesa phone number
              <input value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} placeholder="+254712345678" autoComplete="tel" />
            </label>
          )}
          <p className="farm-checkout-hint">Enter your M-Pesa PIN on your phone to approve the prompt. Do not share your PIN with anyone.</p>
        </section>
        <section className="farm-checkout-items">
          <h3>Order items</h3>
          {activeOrder.items.map((item) => <div key={item.produceId}><span>{item.name} × {item.quantity} {item.unit}</span><strong>{money(Number(item.unitPrice) * Number(item.quantity))}</strong></div>)}
          <div className="farm-checkout-items__total"><span>Total to pay</span><strong>{money(activeOrder.totalAmount)}</strong></div>
        </section>
        {error && <p className="farm-form-error" role="alert">{error}</p>}
        {paymentStatus === 'FAILED' && <button type="button" className="farm-primary-button" disabled={isStartingPayment} onClick={() => startMpesaPayment(activeOrder)}>{isStartingPayment ? 'Sending prompt…' : 'Retry M-Pesa payment'}</button>}
        {paymentStatus === 'SUCCESS' && <button type="button" className="farm-primary-button" onClick={() => history.push('/app/orders')}>View my orders</button>}
        <Link className="farm-text-button farm-checkout-back" to="/app/orders">Go to my orders</Link>
      </>
    )
  }

  if (items.length === 0) {
    return (
      <>
        <PageTitle>My Cart</PageTitle>
        <div className="rounded-lg border border-dashed border-gray-300 px-6 py-12 text-center dark:border-gray-600">
          <p className="font-semibold text-gray-800 dark:text-gray-100">Your cart is empty</p>
          <Link className="mt-4 inline-block text-sm font-semibold text-primary-700 hover:underline" to="/app/produce">Browse fresh produce</Link>
        </div>
      </>
    )
  }

  return (
    <>
      <PageTitle>My Cart</PageTitle>
      {error && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200" role="alert">{error}</p>}
      {deliveryFeeError && <p className="farm-form-error" role="alert">Delivery fee could not be loaded: {deliveryFeeError}. Please reload before checkout.</p>}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          {items.map((item) => (
            <article key={item.produceId.toString()} className="flex flex-col gap-4 rounded-lg bg-white p-4 shadow-sm dark:bg-gray-800 sm:flex-row sm:items-center">
              <img src={item.imageUrl || getProduceImage(item.name)} alt={item.name} width="320" height="240" loading="lazy" decoding="async" className="h-24 w-full rounded-lg object-cover sm:w-28" />
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold text-gray-800 dark:text-gray-100">{item.name}</h2>
                <p className="text-sm text-gray-500">{money(item.unitPrice)} / {item.unit}</p>
                <div className="mt-3 flex items-center gap-2">
                  <button type="button" className="h-9 w-9 rounded border" onClick={() => updateQuantity(item.produceId.toString(), Math.max(1, Number(item.quantity) - 1))}>−</button>
                  <input type="number" min="1" step="1" value={item.quantity} onChange={(event) => updateQuantity(item.produceId.toString(), Number(event.target.value))} className="dkut-field w-20 text-center" />
                  <button type="button" className="h-9 w-9 rounded border" onClick={() => updateQuantity(item.produceId.toString(), Number(item.quantity) + 1)}>+</button>
                  <button type="button" className="ml-auto text-sm font-semibold text-red-600" onClick={() => removeItem(item.produceId.toString())}>Remove</button>
                </div>
              </div>
              <strong className="text-gray-800 dark:text-gray-100">{money(Number(item.unitPrice) * Number(item.quantity))}</strong>
            </article>
          ))}
          <button type="button" className="text-sm font-semibold text-red-600" onClick={clearCart}>Clear cart</button>
        </div>
        <aside className="h-fit rounded-lg bg-white p-5 shadow-sm dark:bg-gray-800">
          <h2 className="mb-4 text-lg font-semibold">Order summary</h2>
          <div className="flex justify-between text-sm"><span>Subtotal</span><span>{money(subtotal)}</span></div>
          <div className="mt-2 flex justify-between text-sm"><span>Delivery fee</span><span>{money(deliveryFee)}</span></div>
          <div className="mt-2 flex justify-between border-t pt-3 text-lg font-bold"><span>Total</span><span>{money(total)}</span></div>
          <label className="mt-5 block text-sm font-semibold">Delivery address
            <textarea value={deliveryAddress} onChange={(event) => setDeliveryAddress(event.target.value)} className="dkut-field mt-2 w-full p-3" rows="3" />
          </label>
          <label className="mt-4 block text-sm font-semibold">Payment option
            <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} className="dkut-field mt-2 w-full px-3">
              <option value="CASH_ON_DELIVERY">Pay on delivery</option>
              <option value="MPESA">M-Pesa</option>
            </select>
          </label>
          {paymentMethod === 'MPESA' && (
            <label className="mt-4 block text-sm font-semibold">M-Pesa phone
              <input value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} className="dkut-field mt-2 w-full px-3" placeholder="+254712345678" />
            </label>
          )}
          <button type="button" disabled={isCheckingOut || isDeliveryFeeLoading || Boolean(deliveryFeeError)} onClick={checkout} className="mt-5 w-full rounded-lg bg-primary-700 px-4 py-3 font-semibold text-white disabled:opacity-60">
            {isDeliveryFeeLoading ? 'Loading delivery fee…' : isCheckingOut ? 'Placing order...' : `Checkout — ${money(total)}`}
          </button>
        </aside>
      </div>
    </>
  )
}
