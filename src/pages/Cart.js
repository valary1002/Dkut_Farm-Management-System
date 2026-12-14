import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useHistory, useLocation } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { useCart } from '../context/CartContext'
import { apiRequest } from '../utils/api'
import { useAuth } from '../context/AuthContext'
import { getQuantityStep, normalizeQuantity } from '../utils/quantity'
import ProduceImage from '../components/ProduceImage'
import { DELIVERY_LOCATIONS, UNIVERSITY_BUILDINGS, getDeliveryDestination, getSavedDeliverySelection } from '../constants/deliveryLocations'

function money(value) {
  return `KES ${Number(value || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function validKenyanPhone(value) {
  return /^(?:(?:\+?254)[17]\d{8}|0[17]\d{8})$/.test(String(value || '').replace(/\s+/g, ''))
}

function phoneLast4(value) {
  return String(value || '').replace(/\D/g, '').slice(-4)
}

function displayItems(order) {
  return (order?.items || []).map((item) => ({
    ...item,
    name: item.produceName || item.name,
    quantity: item.quantityKg ?? item.quantity,
  }))
}

export default function Cart() {
  const history = useHistory()
  const location = useLocation()
  const { user } = useAuth()
  const { items, updateQuantity, removeItem, clearCart } = useCart()
  const checkoutStorageKey = `dkut_mpesa_checkout_${user?.id || 'guest'}`
  const checkoutKeyStorageKey = `${checkoutStorageKey}_key`
  const [activeOrder, setActiveOrder] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(checkoutStorageKey) || 'null') } catch (error) {
      console.error('Unable to restore the pending checkout:', error)
      return null
    }
  })
  const [checkoutStep, setCheckoutStep] = useState(() => sessionStorage.getItem(checkoutStorageKey) ? 'waiting' : 'cart')
  const [deliverySelection, setDeliverySelection] = useState(() => getSavedDeliverySelection(user))
  const [phoneNumber, setPhoneNumber] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(checkoutStorageKey) || 'null')
      return saved?.phoneNumber || user?.phone || ''
    } catch { return user?.phone || '' }
  })
  const [paymentMethod, setPaymentMethod] = useState('MPESA')
  const [error, setError] = useState(location.state?.loginActionError || '')
  const [paymentMessage, setPaymentMessage] = useState(() => activeOrder?.paymentMessage || '')
  const [paymentStatus, setPaymentStatus] = useState(() => activeOrder?.paymentStatus || 'pending')
  const [receiptNumber, setReceiptNumber] = useState(() => activeOrder?.receiptNumber || '')
  const [isCheckingOut, setIsCheckingOut] = useState(false)
  const [isStartingPayment, setIsStartingPayment] = useState(false)
  const [deliveryFee, setDeliveryFee] = useState(0)
  const [isDeliveryFeeLoading, setIsDeliveryFeeLoading] = useState(true)
  const [deliveryFeeError, setDeliveryFeeError] = useState('')
  const [mpesaEnv, setMpesaEnv] = useState('')
  const [phoneTouched, setPhoneTouched] = useState(false)
  const [changePhone, setChangePhone] = useState(false)
  const [remainingSeconds, setRemainingSeconds] = useState(90)
  const pollingRef = useRef(false)
  const checkoutKeyRef = useRef(sessionStorage.getItem(checkoutKeyStorageKey) || '')
  const subtotal = items.reduce((sum, item) => sum + Number(item.unitPrice || 0) * Number(item.quantity || 0), 0)
  const total = subtotal + Number(deliveryFee || 0)
  const deliveryLocation = deliverySelection.deliveryLocation
  const deliveryBuilding = deliverySelection.deliveryBuilding
  const deliveryAddress = getDeliveryDestination({ deliveryLocation, deliveryBuilding })
  const phoneIsValid = validKenyanPhone(phoneNumber)
  const orderItems = displayItems(activeOrder)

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
    apiRequest('/payments/config')
      .then((config) => { if (active) setMpesaEnv(config.mpesaEnv) })
      .catch((requestError) => console.error('Unable to load payment configuration:', requestError))
    return () => { active = false }
  }, [])

  const saveActiveOrder = useCallback((order, changes = {}) => {
    const saved = { ...order, ...changes }
    setActiveOrder(saved)
    sessionStorage.setItem(checkoutStorageKey, JSON.stringify(saved))
    return saved
  }, [checkoutStorageKey])

  const ensureCheckoutKey = () => {
    if (!checkoutKeyRef.current) {
      checkoutKeyRef.current = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `checkout-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
      sessionStorage.setItem(checkoutKeyStorageKey, checkoutKeyRef.current)
    }
    return checkoutKeyRef.current
  }

  const startMpesaPayment = async (order) => {
    setError('')
    setPhoneTouched(true)
    if (!phoneIsValid) {
      setError('Enter a valid Kenyan M-Pesa number such as 0712345678 or +254712345678.')
      return
    }
    setIsStartingPayment(true)
    const deadline = Date.now() + 90_000
    try {
      const response = await apiRequest('/payments/mpesa/stkpush', {
        method: 'POST',
        body: JSON.stringify({ orderId: order.orderId, phone: phoneNumber }),
      })
      const reusedForOtherNumber = response.reused && response.phoneLast4 && response.phoneLast4 !== phoneLast4(phoneNumber)
      const paymentPhone = reusedForOtherNumber ? (order.phoneNumber || phoneNumber) : phoneNumber
      const promptMessage = reusedForOtherNumber
        ? `An earlier prompt is still active for the number ending ${response.phoneLast4}. Wait for it to expire before sending a prompt to the changed number.`
        : response.message
      const saved = saveActiveOrder(order, {
        paymentMethod: 'MPESA',
        phoneNumber: paymentPhone,
        paymentStatus: 'pending',
        paymentMessage: promptMessage,
        amountToPay: response.amount,
        paymentDeadline: deadline,
      })
      setPaymentMessage(promptMessage)
      setPaymentStatus('pending')
      setRemainingSeconds(90)
      setCheckoutStep('waiting')
      setChangePhone(false)
      void saved
    } catch (requestError) {
      setError(requestError.message)
      setPaymentStatus('failed')
      setPaymentMessage(requestError.message)
      if (order) saveActiveOrder(order, { phoneNumber, paymentStatus: 'failed', paymentMessage: requestError.message })
    } finally {
      setIsStartingPayment(false)
    }
  }

  const checkout = async () => {
    setError('')
    if (!deliveryLocation) return setError('Select a delivery location.')
    if (deliveryLocation === 'INSIDE_UNIVERSITY' && !deliveryBuilding) return setError('Select a building or delivery point.')
    if (paymentMethod === 'MPESA' && !phoneIsValid) {
      setPhoneTouched(true)
      return setError('Enter a valid Kenyan M-Pesa number such as 0712345678 or +254712345678.')
    }
    setIsCheckingOut(true)
    try {
      const order = await apiRequest('/orders/checkout', {
        method: 'POST',
        body: JSON.stringify({
          checkoutKey: ensureCheckoutKey(),
          deliveryAddress,
          deliveryLocation,
          deliveryBuilding: deliveryBuilding || null,
          phoneNumber,
          paymentMethod,
        }),
      })
      const orderForPayment = {
        ...order,
        paymentMethod,
        orderNumber: order.orderNumber || order.orderId.slice(-8).toUpperCase(),
        items: order.items || items.map((item) => ({
          produceId: item.produceId,
          produceName: item.name,
          quantityKg: item.quantity,
          unit: item.unit,
          unitPrice: item.unitPrice,
          subtotal: Number(item.unitPrice) * Number(item.quantity),
        })),
        deliveryAddress: order.deliveryAddress || deliveryAddress,
        deliveryDestination: order.deliveryDestination || deliveryAddress,
        deliveryLocation: order.deliveryLocation || deliveryLocation,
        deliveryBuilding: order.deliveryBuilding || deliveryBuilding || null,
        phoneNumber,
      }
      if (paymentMethod === 'MPESA') {
        saveActiveOrder(orderForPayment, { paymentStatus: 'pending' })
        await clearCart()
        setPaymentStatus('pending')
        setCheckoutStep('waiting')
        await startMpesaPayment(orderForPayment)
        return
      }
      await clearCart()
      sessionStorage.removeItem(checkoutKeyStorageKey)
      checkoutKeyRef.current = ''
      history.push('/app/orders', { confirmation: `Order #${order.orderNumber || order.orderId} has been placed. Total to pay: ${money(order.totalAmount)}.` })
    } catch (requestError) {
      console.error('Checkout failed:', requestError)
      setError(requestError.message)
    } finally {
      setIsCheckingOut(false)
    }
  }

  useEffect(() => {
    if (!activeOrder || activeOrder.paymentMethod !== 'MPESA' || paymentStatus !== 'pending') return undefined
    if (!activeOrder.paymentDeadline) saveActiveOrder(activeOrder, { paymentDeadline: Date.now() + 90_000 })
    let active = true
    const updateCountdown = () => {
      const deadline = Number(activeOrder.paymentDeadline || Date.now() + 90_000)
      setRemainingSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)))
    }
    updateCountdown()
    const countdown = window.setInterval(updateCountdown, 1000)
    const poll = async () => {
      if (!active || pollingRef.current || document.visibilityState === 'hidden' || Date.now() >= Number(activeOrder.paymentDeadline || 0)) return
      pollingRef.current = true
      try {
        const status = await apiRequest(`/payments/mpesa/status/${activeOrder.orderId}`)
        if (!active) return
        if (status.status === 'paid' || status.paymentStatus === 'paid') {
          setPaymentStatus('paid')
          setReceiptNumber(status.receiptNumber || '')
          const paidMessage = String(status.orderStatus).toUpperCase() === 'CANCELLED'
            ? status.message || 'Payment was received for this cancelled order. A refund is pending.'
            : 'Payment received and your order is confirmed.'
          setPaymentMessage(paidMessage)
          saveActiveOrder(activeOrder, {
            paymentStatus: 'paid',
            paymentMessage: paidMessage,
            receiptNumber: status.receiptNumber || '',
            amountToPay: status.amount,
            phoneNumber: activeOrder.phoneNumber || phoneNumber,
          })
          await clearCart()
        } else if (status.status === 'failed' || status.paymentStatus === 'failed') {
          setPaymentStatus('failed')
          setPaymentMessage(status.message || 'Payment was not completed. You can try again.')
          saveActiveOrder(activeOrder, { paymentStatus: 'failed', paymentMessage: status.message || 'Payment was not completed.' })
        }
      } catch (requestError) {
        if (active) console.error('Unable to check M-Pesa payment status:', requestError)
      } finally {
        pollingRef.current = false
      }
    }
    const timer = window.setInterval(poll, 3500)
    const onFocus = () => { if (document.visibilityState === 'visible') poll() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    poll()
    return () => {
      active = false
      window.clearInterval(timer)
      window.clearInterval(countdown)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [activeOrder, clearCart, paymentStatus, phoneNumber, saveActiveOrder])

  const returnToCart = () => {
    setCheckoutStep('cart')
    setError('')
  }

  if (checkoutStep === 'waiting' && activeOrder?.paymentMethod === 'MPESA') {
    const amountToPay = Number(activeOrder.amountToPay || Math.round(Number(activeOrder.totalAmount)))
    const timedOut = paymentStatus === 'pending' && remainingSeconds <= 0
    return (
      <>
        <PageTitle>M-Pesa checkout</PageTitle>
        {paymentStatus === 'paid' ? (
          <section className="farm-checkout-status">
            <span className="farm-payment-indicator is-success" aria-hidden="true">✓</span>
            <p className="farm-eyebrow">Payment complete</p>
            <h2>{paymentMessage.includes('refund') ? paymentMessage : 'Thank you. Your order is confirmed.'}</h2>
            <p>Order #{activeOrder.orderNumber || activeOrder.orderId}</p>
            <strong>Amount paid: {money(amountToPay)}</strong>
            {receiptNumber ? <p>M-Pesa receipt: <strong>{receiptNumber}</strong></p> : <p>Your M-Pesa receipt will appear in order details when Daraja sends its confirmation.</p>}
            <button type="button" className="farm-primary-button mt-5" onClick={() => {
              sessionStorage.removeItem(checkoutStorageKey)
              sessionStorage.removeItem(checkoutKeyStorageKey)
              history.push('/app/orders')
            }}>View my orders</button>
          </section>
        ) : (
          <>
            <section className="farm-checkout-status">
              <span className={`farm-payment-indicator${paymentStatus === 'failed' ? ' is-failed' : paymentStatus === 'pending' && !timedOut ? ' is-pending' : ''}`} aria-hidden="true">
                {paymentStatus === 'failed' ? '!' : timedOut ? '…' : '…'}
              </span>
              <p className="farm-eyebrow">{paymentStatus === 'failed' ? 'Payment not completed' : timedOut ? 'Prompt not received?' : 'Waiting for payment'}</p>
              <h2>{paymentStatus === 'pending' ? `Check your phone and enter your M-Pesa PIN to pay ${money(amountToPay)}.` : paymentMessage || 'Payment was not completed.'}</h2>
              {paymentStatus === 'pending' && paymentMessage && <p className="mt-2 text-sm text-gray-500">{paymentMessage}</p>}
              <p>Order #{activeOrder.orderNumber || activeOrder.orderId}</p>
              <strong>Total to pay: {money(amountToPay)}</strong>
              {paymentStatus === 'pending' && !timedOut && <p className="mt-3" role="timer">Checking payment for {Math.floor(remainingSeconds / 60)}:{String(remainingSeconds % 60).padStart(2, '0')}</p>}
              <p className="farm-checkout-hint">Enter your M-Pesa PIN on your phone to approve the prompt. Never share your PIN with anyone.</p>
              {changePhone && (
                <label className="farm-checkout-phone">M-Pesa phone number
                  <input value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} onBlur={() => setPhoneTouched(true)} placeholder="0712345678 or +254712345678" autoComplete="tel" />
                </label>
              )}
              {phoneTouched && !phoneIsValid && <p className="farm-form-error" role="alert">Enter a valid Kenyan M-Pesa phone number.</p>}
              {error && <p className="farm-form-error" role="alert">{error}</p>}
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                {(paymentStatus === 'failed' || timedOut) && (
                  <button type="button" className="farm-primary-button" disabled={isStartingPayment} onClick={() => startMpesaPayment(activeOrder)}>
                    {isStartingPayment ? 'Sending prompt…' : 'Try again'}
                  </button>
                )}
                {!changePhone ? (
                  <button type="button" className="farm-text-button" onClick={() => setChangePhone(true)}>Change phone number</button>
                ) : (
                  <button type="button" className="farm-text-button" disabled={isStartingPayment} onClick={() => startMpesaPayment(activeOrder)}>
                    {isStartingPayment ? 'Sending…' : 'Send prompt to this number'}
                  </button>
                )}
                <button type="button" className="farm-text-button" onClick={() => history.push('/app/orders')}>View my orders</button>
              </div>
            </section>
            <section className="farm-checkout-items">
              <h3>Order items</h3>
              {orderItems.map((item) => <div key={String(item.produceId)}><span>{item.name} × {item.quantity} {item.unit}</span><strong>{money(item.subtotal ?? Number(item.unitPrice) * Number(item.quantity))}</strong></div>)}
              <div className="farm-checkout-items__total"><span>Total to pay</span><strong>{money(amountToPay)}</strong></div>
            </section>
          </>
        )}
      </>
    )
  }

  if (checkoutStep === 'checkout') {
    return (
      <>
        <PageTitle>Checkout</PageTitle>
        <section className="farm-checkout-items">
          <h2>Review your order</h2>
          {items.map((item) => (
            <div key={String(item.produceId)}>
              <span>{item.name} × {item.quantity} {item.unit}</span>
              <strong>{money(Number(item.unitPrice) * Number(item.quantity))}</strong>
            </div>
          ))}
          <div><span>Delivery fee</span><strong>{money(deliveryFee)}</strong></div>
          <div className="farm-checkout-items__total"><span>Total to pay</span><strong>{money(paymentMethod === 'MPESA' ? Math.round(total) : total)}</strong></div>
        </section>
        {mpesaEnv === 'sandbox' && paymentMethod === 'MPESA' && <p className="farm-checkout-hint mt-4">Test mode: sandbox payments don't charge real money and the prompt may not reach a real phone.</p>}
        <div className="farm-checkout-form mt-5">
          <label className="farm-checkout-phone">Select Delivery Location
            <select value={deliveryLocation} onChange={(event) => setDeliverySelection({ deliveryLocation: event.target.value, deliveryBuilding: '' })} required>
              <option value="">Select a location</option>{DELIVERY_LOCATIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          {deliveryLocation === 'INSIDE_UNIVERSITY' && <label className="farm-checkout-phone">Select Building / Delivery Point
            <select value={deliveryBuilding} onChange={(event) => setDeliverySelection((current) => ({ ...current, deliveryBuilding: event.target.value }))} required>
              <option value="">Select a building / delivery point</option>{UNIVERSITY_BUILDINGS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>}
          <label className="farm-checkout-phone">Payment method
            <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
              <option value="MPESA">M-Pesa</option>
              <option value="CASH_ON_DELIVERY">Pay on delivery</option>
            </select>
          </label>
          {paymentMethod === 'MPESA' && (
            <label className="farm-checkout-phone">M-Pesa phone number
              <input value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} onBlur={() => setPhoneTouched(true)} placeholder="0712345678 or +254712345678" autoComplete="tel" inputMode="tel" />
              <small>You will get a prompt on this number to enter your M-Pesa PIN.</small>
              {phoneTouched && !phoneIsValid && <span className="farm-form-error">Use 07XXXXXXXX, 01XXXXXXXX, 2547XXXXXXXX, or +2547XXXXXXXX.</span>}
            </label>
          )}
          {error && <p className="farm-form-error" role="alert">{error}</p>}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" className="farm-primary-button" disabled={isCheckingOut || isStartingPayment || isDeliveryFeeLoading} onClick={checkout}>
              {isCheckingOut || isStartingPayment ? 'Please wait…' : paymentMethod === 'MPESA' ? 'Pay with M-Pesa' : 'Place order'}
            </button>
            <button type="button" className="farm-text-button" onClick={returnToCart}>Back to cart</button>
          </div>
        </div>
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
      <div className="farm-cart-layout">
        <section className="min-w-0">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-gray-600 dark:text-gray-300">{items.length} {items.length === 1 ? 'item' : 'items'}</p>
            <button type="button" className="text-xs font-semibold text-red-700 hover:underline dark:text-red-300" onClick={clearCart}>Clear cart</button>
          </div>
          <div className="farm-cart-grid">
            {items.map((item) => (
              <article key={item.produceId.toString()} className="farm-cart-item">
                <div className="farm-cart-item__media">
                  <ProduceImage produce={item} alt={item.name} className="h-full w-full" />
                  <button
                    type="button"
                    className="farm-cart-item__remove"
                    onClick={() => removeItem(item.produceId.toString())}
                    aria-label={`Remove ${item.name} from cart`}
                    title="Remove item"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M4 7h16M9 7V4h6v3m3 0-.8 13H6.8L6 7m4 4v5m4-5v5" />
                    </svg>
                  </button>
                </div>
                <div className="farm-cart-item__body">
                  <h2 title={item.name}>{item.name}</h2>
                  <p className="farm-cart-item__price">{money(item.unitPrice)} / {item.unit}</p>
                  <div className="farm-cart-item__quantity" aria-label={`Quantity of ${item.name}`}>
                    <button
                      type="button"
                      aria-label={`Decrease ${item.name} quantity`}
                      onClick={() => updateQuantity(item.produceId.toString(), normalizeQuantity(Number(item.quantity) - getQuantityStep(item.unit), item.unit))}
                    >−</button>
                    <input
                      type="number"
                      min={getQuantityStep(item.unit)}
                      step={getQuantityStep(item.unit)}
                      aria-label={`${item.name} quantity`}
                      value={item.quantity}
                      onChange={(event) => updateQuantity(item.produceId.toString(), normalizeQuantity(event.target.value, item.unit))}
                    />
                    <button
                      type="button"
                      aria-label={`Increase ${item.name} quantity`}
                      onClick={() => updateQuantity(item.produceId.toString(), normalizeQuantity(Number(item.quantity) + getQuantityStep(item.unit), item.unit))}
                    >+</button>
                  </div>
                  <div className="farm-cart-item__line-total">
                    <span>Line total</span>
                    <strong>{money(Number(item.unitPrice) * Number(item.quantity))}</strong>
                  </div>
                </div>
              </article>
            ))}
          </div>
          <Link className="farm-cart-continue" to="/app/produce">← Continue shopping</Link>
        </section>
        <aside className="farm-cart-summary">
          <h2>Order summary</h2>
          <div className="farm-cart-summary__row"><span>Subtotal</span><strong>{money(subtotal)}</strong></div>
          <div className="farm-cart-summary__row"><span>Delivery fee</span><strong>{money(deliveryFee)}</strong></div>
          <div className="farm-cart-summary__total"><span>Total</span><strong>{money(total)}</strong></div>
          <button type="button" className="farm-primary-button" disabled={isDeliveryFeeLoading} onClick={() => setCheckoutStep('checkout')}>Checkout</button>
        </aside>
      </div>
    </>
  )
}
