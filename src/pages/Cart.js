import React, { useState } from 'react'
import { Link, useHistory, useLocation } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { useCart } from '../context/CartContext'
import { apiRequest } from '../utils/api'
import { getProduceImage } from '../utils/produceImages'

function money(value) {
  return `KES ${Number(value || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export default function Cart() {
  const history = useHistory()
  const location = useLocation()
  const { items, updateQuantity, removeItem, clearCart } = useCart()
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('CASH_ON_DELIVERY')
  const [error, setError] = useState(location.state?.loginActionError || '')
  const [isCheckingOut, setIsCheckingOut] = useState(false)
  const subtotal = items.reduce((sum, item) => sum + Number(item.unitPrice || 0) * Number(item.quantity || 0), 0)

  const checkout = async () => {
    setError('')
    if (!deliveryAddress.trim()) return setError('Delivery address is required')
    if (paymentMethod === 'MPESA' && !/^\+?2547\d{8}$/.test(phoneNumber.replace(/\s/g, ''))) {
      return setError('Enter a valid M-Pesa number such as +254712345678')
    }
    setIsCheckingOut(true)
    try {
      const order = await apiRequest('/orders/checkout', {
        method: 'POST',
        body: JSON.stringify({ deliveryAddress, phoneNumber, paymentMethod }),
      })
      if (paymentMethod === 'MPESA') {
        await apiRequest(`/payments/orders/${order.orderId}`, {
          method: 'POST',
          body: JSON.stringify({ amount: order.totalAmount, phoneNumber, paymentMethod: 'MPESA' }),
        })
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
          <div className="mt-2 flex justify-between border-t pt-3 text-lg font-bold"><span>Total</span><span>{money(subtotal)}</span></div>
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
          <button type="button" disabled={isCheckingOut} onClick={checkout} className="mt-5 w-full rounded-lg bg-primary-700 px-4 py-3 font-semibold text-white disabled:opacity-60">
            {isCheckingOut ? 'Placing order...' : `Checkout — ${money(subtotal)}`}
          </button>
        </aside>
      </div>
    </>
  )
}
