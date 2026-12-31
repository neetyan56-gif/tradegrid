# Map integration: for a later mission

Not built. Calendar, Job sites shows a **position preview**: where fictional coordinates lie relative to each other. It is labelled as not a street map, and calls no outside service.

## What exists

`customer_addresses.latitude` and `longitude`, both optional. Only sample data fills them. Addresses never change in place, so coordinates always match their text.

## Needed

1. **A provider for map images.** OpenStreetMap's public tile server forbids heavy commercial use. Compare free allowances, whether a card is required, and terms before choosing.
2. **A way to turn addresses into coordinates**, called by the API, never the browser, so keys stay private and each address is looked up once.
3. **Gateway policy:** the Content-Security-Policy allows only TradeGrid's own addresses. The provider's exact addresses must be added.
4. **Privacy:** customer addresses would go to another company. The privacy policy has to say so first.

Never part of this: live positions of employees.
