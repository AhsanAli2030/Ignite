'use client';

import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

interface QuantitySelectorProps {
  min?: number;
  max?: number;
  defaultValue?: number;
  value?: number;
  onChange?: (quantity: number) => void;
  disabled?: boolean;
  className?: string;
}

export function QuantitySelector({
  min = 1,
  max = 999,
  defaultValue = 1,
  value,
  onChange,
  disabled = false,
  className,
}: QuantitySelectorProps) {
  const [internalQuantity, setInternalQuantity] = useState(defaultValue);
  
  // Use controlled mode if value prop is provided
  const quantity = value !== undefined ? value : internalQuantity;
  const setQuantity = value !== undefined && onChange ? onChange : setInternalQuantity;

  const handleDecrease = () => {
    const newQuantity = Math.max(min, quantity - 1);
    setQuantity(newQuantity);
  };

  const handleIncrease = () => {
    const newQuantity = Math.min(max, quantity + 1);
    setQuantity(newQuantity);
  };

  return (
    <div className={cn('flex items-center bg-muted rounded-full px-4 py-2', className)}>
      <button
        type="button"
        onClick={handleDecrease}
        disabled={disabled || quantity <= min}
        className="w-4 h-4 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        aria-label="Decrease quantity"
      >
        <Minus className="w-4 h-4" />
      </button>
      <span className="mx-4 font-bold">{quantity}</span>
      <button
        type="button"
        onClick={handleIncrease}
        disabled={disabled || quantity >= max}
        className="w-4 h-4 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        aria-label="Increase quantity"
      >
        <Plus className="w-4 h-4" />
      </button>
    </div>
  );
}
