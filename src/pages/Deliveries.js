import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { apiRequest } from '../utils/api'
import { getDeliveryDestination } from '../constants/deliveryLocations'

function Deliveries() {
  const [deliveries, setDeliveries] = useState([])
  const [orders, setOrders] = useState([])
  const [orderId, setOrderId] = useState('')
  const [assignedTo, setAssignedTo] = useState('')
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const pageSize = 50
  useEffect(() => { Promise.all([apiRequest(`/deliveries?page=${page}&limit=${pageSize}`, { noCache: true }), apiRequest('/orders?limit=100&page=1')]).then(([deliveryResult, orderResult]) => { setDeliveries(deliveryResult.items || []); setTotal(Number(deliveryResult.total || 0)); setOrders(orderResult.items || []) }).catch((requestError) => setError(requestError.message)) }, [page])
  const selectedOrder = orders.find((order) => order.id === orderId)
  const createDelivery = async (event) => { event.preventDefault(); try { const created = await apiRequest(`/deliveries/orders/${orderId}`, { method: 'POST', body: JSON.stringify({ assignedTo }) }); const order = orders.find((item) => item.id === orderId); const destination = created.deliveryDestination || getDeliveryDestination(order); setDeliveries((items) => [...items, { id: created.id, orderId, deliveryDestination: destination, deliveryAddress: destination, assignedTo, deliveryStatus: 'PENDING' }]); setOrderId(''); setAssignedTo('') } catch (requestError) { setError(requestError.message) } }

  return (
    <>
      <PageTitle>Delivery Management</PageTitle>
      {error && <p className="mb-4 text-red-600">{error}</p>}
      <form className="grid gap-3 p-4 mb-6 bg-white rounded-lg shadow-md dark:bg-gray-800 md:grid-cols-4" onSubmit={createDelivery}><select required value={orderId} onChange={(event) => setOrderId(event.target.value)}><option value="">Select order</option>{orders.map((order) => <option key={order.id} value={order.id}>#{order.id}</option>)}</select><div className="min-w-0 rounded border p-2 text-sm"><span className="block text-xs text-gray-500">Delivery destination</span><span className="break-words">{getDeliveryDestination(selectedOrder) || 'Select an order'}</span></div><input className="p-2 border rounded" placeholder="Assigned to" value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)} /><button className="px-4 py-2 text-white bg-green-600 rounded" type="submit">Create delivery</button></form>
      <div className="grid gap-3 sm:grid-cols-2">{deliveries.map((delivery) => <article key={delivery.id} className="dkut-panel min-w-0 p-4"><div className="flex items-start justify-between gap-3"><strong>Order #{String(delivery.orderId).slice(-8)}</strong><span className="text-xs font-semibold">{delivery.deliveryStatus}</span></div><p className="mt-2 break-words text-sm text-gray-600 dark:text-gray-300">{getDeliveryDestination(delivery)}</p><p className="mt-1 text-xs text-gray-500">Assigned to: {delivery.assignedTo || 'Unassigned'}</p><Link className="mt-3 inline-block text-sm font-bold text-primary-700 underline dark:text-primary-300" to={`/app/orders?orderId=${delivery.orderId}`}>Open order and delivery actions</Link></article>)}</div>
      {total > pageSize && <nav className="mt-5 flex items-center justify-between gap-3" aria-label="Delivery pages"><button type="button" className="semantic-button semantic-button--outline" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><span className="text-sm text-t-muted">Page {page} of {Math.ceil(total / pageSize)} · {total} deliveries</span><button type="button" className="semantic-button semantic-button--outline" disabled={page >= Math.ceil(total / pageSize)} onClick={() => setPage((value) => value + 1)}>Next</button></nav>}
    </>
  )
}

export default Deliveries
