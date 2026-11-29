import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { api } from '../../api.js';
import PymeWizard from '../PymeWizard.jsx';

vi.mock('../../api.js', () => ({
  api: {
    options: vi.fn(() => Promise.resolve({ compliance: ['cookies', 'terminos', 'pagos', 'fiscal'], github: false })),
    jobs: vi.fn(() => Promise.resolve({ jobs: [] })),
    enqueueRun: vi.fn(() => Promise.resolve({ job: { id: 42 } })),
    action: vi.fn(() => Promise.resolve({ ok: true })),
  },
}));

describe('PymeWizard', () => {
  it('muestra los 4 presets de tipo de negocio', () => {
    render(<PymeWizard />);
    expect(screen.getByText('Tienda / catálogo')).toBeTruthy();
    expect(screen.getByText('Servicios / página web')).toBeTruthy();
    expect(screen.getByText('Reservas / turnos')).toBeTruthy();
    expect(screen.getByText('Contenido / blog')).toBeTruthy();
  });

  it('preset → datos: exige nombre para avanzar', async () => {
    render(<PymeWizard />);
    fireEvent.click(screen.getByText('Tienda / catálogo'));
    const next = screen.getByText('siguiente');
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Nombre del negocio *'), {
      target: { value: 'Panadería La Espiga' },
    });
    expect(screen.getByText('siguiente').disabled).toBe(false);
  });

  it('confirmación muestra resumen con la idea armada', async () => {
    render(<PymeWizard />);
    fireEvent.click(screen.getByText('Servicios / página web'));
    fireEvent.change(screen.getByLabelText('Nombre del negocio *'), {
      target: { value: 'Estudio Gómez' },
    });
    fireEvent.click(screen.getByText('siguiente'));
    fireEvent.click(screen.getByText('siguiente'));
    fireEvent.click(screen.getByText('siguiente'));
    expect(screen.getByText('Estudio Gómez')).toBeTruthy();
    expect(screen.getByText(/Landing de servicios para "Estudio Gómez"/)).toBeTruthy();
  });
});
