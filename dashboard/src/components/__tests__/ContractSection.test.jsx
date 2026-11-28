import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ContractSection, { openapiYaml } from '../ContractSection.jsx';

const contract = {
  version: 1,
  _note: 'spec inferida',
  endpoints: [
    {
      method: 'GET',
      path: '/api/products/:param',
      query: ['category', 'limit'],
      calledFrom: ['src/pages/List.jsx'],
      sends: [],
      consumes: [
        { name: 'id', type: 'string' },
        { name: 'price', type: 'number' },
        { name: 'items', type: 'array' },
      ],
    },
    {
      method: 'POST',
      path: '/api/orders',
      query: [],
      calledFrom: ['src/pages/Checkout.jsx'],
      sends: ['items', 'email'],
      consumes: [{ name: 'orderId', type: 'string' }],
    },
  ],
};

describe('ContractSection', () => {
  it('renderiza tabla de endpoints con badges, query y campos', () => {
    render(<ContractSection contract={contract} slug="app" />);
    expect(screen.getByText('Contrato de datos')).toBeTruthy();
    expect(screen.getByText('GET')).toBeTruthy();
    expect(screen.getByText('POST')).toBeTruthy();
    expect(screen.getByText('/api/products/:param')).toBeTruthy();
    expect(screen.getByText('?category, limit')).toBeTruthy();
    expect(screen.getByText('→ items, email')).toBeTruthy();
    expect(screen.getByText(/id: string/)).toBeTruthy();
  });

  it('sin endpoints → no renderiza nada', () => {
    const { container } = render(<ContractSection contract={{ endpoints: [] }} />);
    expect(container.innerHTML).toBe('');
    const { container: c2 } = render(<ContractSection contract={null} />);
    expect(c2.innerHTML).toBe('');
  });

  it('declara spec inferida en el badge', () => {
    render(<ContractSection contract={contract} slug="app" />);
    expect(screen.getByText('spec inferida por escaneo estático')).toBeTruthy();
  });
});

describe('openapiYaml', () => {
  const yaml = openapiYaml(contract);

  it('emite openapi 3 con paths {param} y métodos lowercase', () => {
    expect(yaml).toContain('openapi: 3.0.3');
    expect(yaml).toContain('"/api/products/{param}":');
    expect(yaml).toContain('get:');
    expect(yaml).toContain('post:');
  });

  it('path params + query params declarados', () => {
    expect(yaml).toContain('in: path');
    expect(yaml).toContain('in: query');
    expect(yaml).toContain('"category"');
    expect(yaml).toContain('required: true');
  });

  it('requestBody desde sends solo en métodos con body', () => {
    expect(yaml).toContain('requestBody:');
    expect(yaml).toContain('"items": { type: string }');
    expect(yaml).toContain('"email": { type: string }');
  });

  it('response properties desde consumes con type-hints', () => {
    expect(yaml).toContain('"price": { type: number }');
    expect(yaml).toContain('type: array');
    expect(yaml).toContain('items: { type: string }');
  });

  it('declara spec inferida en info.description', () => {
    expect(yaml).toContain('inferida');
  });
});
