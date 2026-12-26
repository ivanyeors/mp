"use client"

import * as React from "react"

import { Input } from "@/components/ui/input"
import { phoneCountry } from "@/lib/appointments/phone-country"
import { cn } from "cn"

type MobileInputProps = Omit<React.ComponentProps<"input">, "type" | "value"> & { value: string; country?: string }

const MobileInput = React.forwardRef<HTMLInputElement, MobileInputProps>(
  ({ className, value, country: home, ...props }, ref) => {
    const country = phoneCountry(value, home)
    const dialCode = home && country && !value.trim().startsWith("+") ? `+${country.dialCode}` : null
    return (
      <div className="relative w-full">
        <span
          role="img"
          aria-label={country ? `${country.name} (+${country.dialCode})` : "Country not recognised"}
          title={country ? `${country.name} (+${country.dialCode})` : "Country not recognised"}
          data-phone-country={country?.iso ?? ""}
          className="pointer-events-none absolute left-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5 text-base leading-none"
        >
          {country ? country.flag : "🌐"}
          {dialCode ? <span className="text-muted-foreground md:text-sm">{dialCode}</span> : null}
        </span>
        <Input
          ref={ref}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={value}
          className={cn(dialCode ? "pl-[5.5rem]" : "pl-10", className)}
          {...props}
        />
      </div>
    )
  }
)
MobileInput.displayName = "MobileInput"

export { MobileInput }
