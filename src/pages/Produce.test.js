import React from 'react'
import { fireEvent, render } from '@testing-library/react'
import Produce from './Produce'
import { apiRequest } from '../utils/api'

jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'Administrator' } }) }))
jest.mock('../utils/api', () => ({ apiRequest: jest.fn() }))
jest.mock('../components/ProduceImage', () => ({ produce }) => <div>{produce?.name || 'Image placeholder'}</div>)
jest.mock('../components/ProduceImageUploader', () => ({ onChange, onUploadingChange }) => (
  <div>
    <input aria-label="Produce image file" type="file" onChange={() => onChange({ url: 'https://images.example.test/produce.jpg', publicId: 'produce/test' })} />
    <button type="button" onClick={() => onUploadingChange(true)}>Simulate upload</button>
  </div>
))

const existingProduce = {
  id: 'produce-1',
  name: 'Potatoes',
  category: 'Vegetables',
  description: 'Existing crop',
  specifications: 'Grade A',
  sellingPrice: 40,
  quantityAvailable: 12,
  unit: 'kg',
  isPublished: true,
  imageUrl: 'https://images.example.test/potatoes.jpg',
  imagePublicId: 'produce/potatoes',
}

function setup() {
  apiRequest.mockResolvedValue({ items: [existingProduce], total: 1, categories: ['Vegetables'] })
  return render(<Produce />)
}

describe('Admin produce editor input state', () => {
  beforeEach(() => apiRequest.mockClear())

  test('typing and selecting every field in Add mode does not trigger the error boundary', async () => {
    const view = setup()
    await view.findByText('Edit')
    fireEvent.click(view.getByText('Add produce'))

    fireEvent.change(view.getByLabelText('Produce name'), { target: { name: 'name', value: 'Tomatoes' } })
    fireEvent.change(view.getByLabelText('Category'), { target: { name: 'category', value: 'Vegetables' } })
    fireEvent.change(view.getByLabelText('Description'), { target: { name: 'description', value: 'Fresh tomatoes' } })
    fireEvent.change(view.getByLabelText('Specifications'), { target: { name: 'specifications', value: 'Grade A' } })
    fireEvent.change(view.getByLabelText('Price (KES)'), { target: { name: 'price', value: '35.50' } })
    fireEvent.change(view.getByLabelText('Available quantity'), { target: { name: 'quantity', value: '5.5' } })
    fireEvent.change(view.getByLabelText('Unit'), { target: { name: 'unit', value: 'kg' } })
    fireEvent.click(view.getByLabelText('Publish now'))
    fireEvent.change(view.getByLabelText('Produce image file'), { target: { files: [new File(['test'], 'tomatoes.jpg', { type: 'image/jpeg' })] } })

    expect(view.getByLabelText('Produce name').value).toBe('Tomatoes')
    expect(view.getByLabelText('Price (KES)').value).toBe('35.50')
    expect(view.getByLabelText('Available quantity').value).toBe('5.5')
    expect(view.getByLabelText('Publish now').checked).toBe(false)
    expect(view.container.querySelector('[role="alert"]')).toBeNull()
  })

  test('editing existing produce retains field values and accepts changes without an error boundary', async () => {
    const view = setup()
    await view.findByText('Edit')
    fireEvent.click(view.getByText('Edit'))

    expect(view.getByLabelText('Produce name').value).toBe('Potatoes')
    expect(view.getByLabelText('Price (KES)').value).toBe('40')
    fireEvent.change(view.getByLabelText('Produce name'), { target: { name: 'name', value: 'Baby potatoes' } })
    fireEvent.change(view.getByLabelText('Price (KES)'), { target: { name: 'price', value: '42.25' } })
    fireEvent.change(view.getByLabelText('Specifications'), { target: { name: 'specifications', value: 'New season, Grade A' } })

    expect(view.getByLabelText('Produce name').value).toBe('Baby potatoes')
    expect(view.getByLabelText('Price (KES)').value).toBe('42.25')
    expect(view.getByLabelText('Specifications').value).toBe('New season, Grade A')
    expect(view.container.querySelector('[role="alert"]')).toBeNull()
  })
})
