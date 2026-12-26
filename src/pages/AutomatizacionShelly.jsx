import React from 'react';
import AutomatizacionLayout from '@/components/automatizacion/AutomatizacionLayout';
import ShellyPanel from '@/components/automatizacion/ShellyPanel';

export default function AutomatizacionShelly() {
  return (
    <AutomatizacionLayout active="shelly">
      <ShellyPanel />
    </AutomatizacionLayout>
  );
}