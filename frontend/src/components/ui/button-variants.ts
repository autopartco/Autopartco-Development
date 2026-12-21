import { cva } from "class-variance-authority"

export const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center rounded-md border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap ap-transition-colors outline-none select-none active:not-disabled:scale-97 disabled:pointer-events-none disabled:opacity-50 disabled:aria-busy:opacity-75 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "ap-sheen bg-ap-red text-ap-white hover:bg-ap-red-hover active:bg-ap-red-hover [&_svg:not(.ap-live)]:transition-transform [&_svg:not(.ap-live)]:duration-200 hover:not-disabled:[&_svg:not(.ap-live)]:translate-x-0.5",
        outline:
          "border-input bg-ap-white text-ap-graphite hover:border-ap-graphite hover:bg-ap-paper aria-expanded:bg-ap-paper",
        secondary:
          "border-input bg-ap-white text-ap-graphite hover:border-ap-graphite hover:bg-ap-paper aria-expanded:bg-ap-paper",
        ghost:
          "text-ap-graphite hover:bg-ap-paper aria-expanded:bg-ap-paper",
        destructive:
          "bg-ap-danger text-ap-white hover:bg-[color-mix(in_oklab,var(--ap-danger),black_18%)]",
        link: "font-semibold text-ap-red underline-offset-4 hover:text-ap-red-hover hover:underline",
      },
      size: {
        default:
          "h-11 gap-2 px-4 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        xs: "h-7 gap-1 rounded-sm px-2 text-xs has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-9 gap-1.5 px-3 text-[0.8125rem] has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-12 gap-2 px-5 text-base has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        icon: "size-11",
        "icon-xs": "size-7 rounded-sm [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-9",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)
