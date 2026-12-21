# Parcelo authentication and roles

## Sign-in
All Parcelo staff and driver accounts sign in through single sign-on with the company's Okta, using SAML. Parcelo does not store passwords and has no email and password login. Sessions last eight hours and then the user must sign in again through Okta.

## Roles
There are three roles: admin, dispatcher and driver. Admins manage users and billing settings. Dispatchers assign parcels to drivers. Drivers see only their own route and the parcels on it. A driver account is created by an admin when the courier's company adds the driver in Okta.

## Offline use
The driver app caches the route for the day. A driver who loses signal can still scan parcels; scans are uploaded when the connection returns.
