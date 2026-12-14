import React, { useState } from 'react'
import { useHistory, useLocation, Link } from 'react-router-dom'
import { Button, Input, Label, Select } from '@windmill/react-ui'
import PageTitle from '../components/Typography/PageTitle'
import { useAuth } from '../context/AuthContext'
import { apiRequest } from '../utils/api'
import ProduceImage from '../components/ProduceImage'
import { DELIVERY_LOCATIONS, UNIVERSITY_BUILDINGS, getSavedDeliverySelection } from '../constants/deliveryLocations'

function Purchase() {
  const { user } = useAuth()
  const history = useHistory()
  const location = useLocation()
  const item = location.state?.item
  const [quantity, setQuantity] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [deliverySelection, setDeliverySelection] = useState(() => getSavedDeliverySelection(user))
  const [error, setError] = useState('')

  if (user?.role !== 'Customer') {
    return (
      <div className="p-6 text-center bg-white rounded-lg shadow-md dark:bg-gray-800">
        <p className="mb-4 text-gray-700 dark:text-gray-300">Only customers can place produce purchases.</p>
        <Link className="font-semibold text-green-600 hover:underline dark:text-green-400" to="/app/dashboard">
          Return home
        </Link>
      </div>
    )
  }

  if (!item) {
    return (
      <div className="p-6 text-center bg-white rounded-lg shadow-md dark:bg-gray-800">
        <p className="mb-4 text-gray-700 dark:text-gray-300">Choose a produce item before starting a purchase.</p>
        <Button onClick={() => history.push('/app/produce')}>Browse produce</Button>
      </div>
    )
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const requestedQuantity = Number(quantity)

    if (!requestedQuantity || requestedQuantity <= 0) {
      setError('Enter the number of kilograms you want to purchase.')
      return
    }

    if (requestedQuantity > item.quantity) {
      setError(`Only ${item.quantity} ${item.unit} of ${item.name} is available.`)
      return
    }

    const normalizedPhone = phoneNumber.replace(/\s+/g, '')
    if (!/^(?:\+254|254|0)7\d{8}$/.test(normalizedPhone)) {
      setError('Enter a valid Kenyan phone number, for example 0712345678.')
      return
    }

    if (!deliverySelection.deliveryLocation) {
      setError('Select a delivery location.')
      return
    }
    if (deliverySelection.deliveryLocation === 'INSIDE_UNIVERSITY' && !deliverySelection.deliveryBuilding) {
      setError('Select a building or delivery point.')
      return
    }

    setError('')
    try {
      const order = await apiRequest('/orders', {
        method: 'POST',
        body: JSON.stringify({
          deliveryLocation: deliverySelection.deliveryLocation,
          deliveryBuilding: deliverySelection.deliveryBuilding || null,
          phoneNumber: normalizedPhone,
          items: [{ produceId: item.id, quantityKg: requestedQuantity }],
        }),
      })
      history.push('/app/orders', {
        confirmation: `Order #${order.orderId} has been received for ${requestedQuantity} ${item.unit}. Payment will be collected on delivery. ${order.notification?.message || ''}`,
      })
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  return (
    <>
      <PageTitle>Complete Your Purchase</PageTitle>
      <div className="grid gap-8 mb-8 lg:grid-cols-2">
        <div className="overflow-hidden bg-white rounded-lg shadow-md dark:bg-gray-800">
          <ProduceImage produce={item} alt={item.name} className="w-full" aspectRatio="4 / 3" />
          <div className="p-6">
            <h2 className="mb-2 text-2xl font-semibold text-gray-800 dark:text-gray-100">{item.name}</h2>
            <p className="mb-2 text-sm text-gray-600 dark:text-gray-400">{item.category}</p>
            <p className="mb-2 text-sm text-gray-600 dark:text-gray-400">Available: {item.quantity} {item.unit}</p>
            <p className="text-lg font-semibold text-green-600 dark:text-green-400">KES {item.sellingPrice} / {item.unit}</p>
          </div>
        </div>

        <form className="p-6 bg-white rounded-lg shadow-md dark:bg-gray-800" onSubmit={handleSubmit}>
          <h2 className="mb-6 text-lg font-semibold text-gray-800 dark:text-gray-100">Purchase details</h2>
          <Label className="mb-5">
            <span className="text-gray-700 dark:text-gray-300">How many kilograms?</span>
            <Input
              className="mt-1"
              type="number"
              min="1"
              max={item.quantity}
              step="0.1"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder={`Up to ${item.quantity} ${item.unit}`}
            />
          </Label>
          <Label className="mb-5">
            <span className="text-gray-700 dark:text-gray-300">Phone number</span>
            <Input
              className="mt-1"
              type="tel"
              value={phoneNumber}
              onChange={(event) => setPhoneNumber(event.target.value)}
              placeholder="0712345678"
              inputMode="tel"
            />
          </Label>
          <Label className="mb-5">
            <span className="text-gray-700 dark:text-gray-300">Select Delivery Location</span>
            <Select className="mt-1" value={deliverySelection.deliveryLocation} onChange={(event) => setDeliverySelection({ deliveryLocation: event.target.value, deliveryBuilding: '' })} required>
              <option value="">Select a location</option>{DELIVERY_LOCATIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </Select>
          </Label>
          {deliverySelection.deliveryLocation === 'INSIDE_UNIVERSITY' && <Label className="mb-5">
            <span className="text-gray-700 dark:text-gray-300">Select Building / Delivery Point</span>
            <Select className="mt-1" value={deliverySelection.deliveryBuilding} onChange={(event) => setDeliverySelection((current) => ({ ...current, deliveryBuilding: event.target.value }))} required>
              <option value="">Select a building / delivery point</option>{UNIVERSITY_BUILDINGS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </Select>
          </Label>}
          {error && <p className="mb-4 text-sm text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex flex-wrap gap-3">
            <Button type="submit">Confirm purchase</Button>
            <Button type="button" layout="outline" onClick={() => history.goBack()}>Back to produce</Button>
          </div>
        </form>
      </div>
    </>
  )
}

export default Purchase
