export const PREDEFINED_CATEGORIES = [
  { value: 'Comida', type: 'expense' },
  { value: 'Transporte', type: 'expense' },
  { value: 'Hogar', type: 'expense' },
  { value: 'Salud', type: 'expense' },
  { value: 'Entretenimiento', type: 'expense' },
  { value: 'Educacion', type: 'expense' },
  { value: 'Servicios', type: 'expense' },
  { value: 'Otros', type: 'expense' },
  { value: 'Salario', type: 'income' },
  { value: 'Freelance', type: 'income' },
  { value: 'Inversiones', type: 'income' },
  { value: 'Ventas', type: 'income' },
  { value: 'Otros ingresos', type: 'income' },
]

export function isValidCategory(category, type) {
  return PREDEFINED_CATEGORIES.some((item) => item.value === category && item.type === type)
}
