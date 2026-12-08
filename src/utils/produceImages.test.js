import { getProduceImage } from './produceImages'

describe('produce image URL resolution', () => {
  const previousApiUrl = process.env.REACT_APP_API_URL

  afterEach(() => {
    if (previousApiUrl === undefined) delete process.env.REACT_APP_API_URL
    else process.env.REACT_APP_API_URL = previousApiUrl
  })

  test('reads canonical and legacy remote image fields and upgrades HTTP', () => {
    expect(getProduceImage({ image: { url: 'https://cdn.example.test/tomato.jpg' } })).toBe('https://cdn.example.test/tomato.jpg')
    expect(getProduceImage({ imageUrl: 'http://cdn.example.test/onions.jpg' })).toBe('https://cdn.example.test/onions.jpg')
    expect(getProduceImage({ imageUrl: 'http://cdn.example.test/fresh onions.jpg' })).toBe('https://cdn.example.test/fresh%20onions.jpg')
    expect(getProduceImage({ images: [{ secure_url: 'https://cdn.example.test/beans.jpg' }] })).toBe('https://cdn.example.test/beans.jpg')
  })

  test('prefixes relative image paths with the API origin', () => {
    process.env.REACT_APP_API_URL = 'https://farm-api.example.test/api'
    expect(getProduceImage({ imageUrl: '/uploads/potatoes.jpg' })).toBe('https://farm-api.example.test/uploads/potatoes.jpg')
  })

  test('uses Cloudinary thumbnail and detail transformations only for Cloudinary images', () => {
    const produce = { imageUrl: 'https://res.cloudinary.com/farm/image/upload/produce/maize.jpg' }
    expect(getProduceImage(produce)).toBe('https://res.cloudinary.com/farm/image/upload/f_auto,q_auto,w_400,h_300,c_fill/produce/maize.jpg')
    expect(getProduceImage(produce, 'detail')).toBe('https://res.cloudinary.com/farm/image/upload/f_auto,q_auto,w_1200/produce/maize.jpg')
    expect(getProduceImage({ imageUrl: 'https://cdn.example.test/maize.jpg' })).toBe('https://cdn.example.test/maize.jpg')
  })

  test('ignores base64 and unsupported Windows paths', () => {
    expect(getProduceImage({ imageUrl: 'data:image/png;base64,abc' })).toBeNull()
    expect(getProduceImage({ imageUrl: 'C:\\uploads\\tomatoes.jpg' })).toBeNull()
  })
})