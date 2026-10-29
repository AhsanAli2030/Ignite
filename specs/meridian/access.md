# MERIDIAN — access

Every rule is deny-by-default, and the API is the boundary. The UI hides what a role can't do.

## Roles and groups

| Role | Group(s) | Lands on |
|---|---|---|
| ADMIN | STAFF, INTAKE, ESTATE, CONTENT | `/console` |
| PROGRAMMES | STAFF, INTAKE | `/console/applications` |
| FACILITIES | STAFF, ESTATE | `/console/space` |
| OUTREACH | STAFF, CONTENT | `/console/jobs` |
| TENANT | – | `/company` |
| APPLICANT | – | `/me` |

**Scopes:**
- **APPLICANT** sees only rows whose `applicant` is them: StartupApplication, SpaceApplication, VisitRequest,
  VenueBooking, Enquiry.
- **TENANT** sees only their own Job rows (`rep`). Their company is found through `Tenant.rep`; editing it is checked by `editProfile` (`$row.rep` = the caller). Tenant fields are public anyway (see elements.md D11).

Another person's row returns 404.

## Role × page

| Page | Anonymous | APPLICANT | TENANT | PROGRAMMES | FACILITIES | OUTREACH | ADMIN |
|---|---|---|---|---|---|---|---|
| Every public page | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Apply / book / contact wizards | ✓ (step 1 signs up) | ✓ | ✓ (applies as their own role only if APPLICANT; otherwise shown "use an applicant account") | – | – | – | – |
| `/me/**` | → sign in | ✓ | – | – | – | – | – |
| `/company/**` | → sign in | – | ✓ | – | – | – | – |
| Console dashboard | → sign in | – | – | ✓ | ✓ | ✓ | ✓ |
| How it works (diagrams) | – | – | – | – | – | – | ✓ |
| Startup applications, Programmes | – | – | – | ✓ | – | – | ✓ |
| Space, Visits, Venues | – | – | – | – | ✓ | – | ✓ |
| Enquiries, Jobs, Articles, Directory, Site content | – | – | – | – | – | ✓ | ✓ |
| Team (staff accounts) | – | – | – | – | – | – | ✓ |

## Role × action

| Entity | list / detail | create | update | delete | Workflow actions |
|---|---|---|---|---|---|
| Programme, ProgrammePart, Resource | STAFF | INTAKE | INTAKE | ADMIN | – |
| Stat, Milestone, Offering, Faq | STAFF | CONTENT | CONTENT | ADMIN | – |
| Tenant | TENANT, STAFF | CONTENT | CONTENT (TENANT through `editProfile`, own only) | ADMIN | linkRep: CONTENT |
| TenantRep | TENANT (own), STAFF | registration | CONTENT (link the company) | ADMIN | – |
| Partner, Person, Author | STAFF | CONTENT | CONTENT | ADMIN | – |
| Venue, VenuePhoto | STAFF | ESTATE | ESTATE | ADMIN | – |
| Article | STAFF | CONTENT | CONTENT | ADMIN | publish, archive: CONTENT |
| Job | TENANT (own), STAFF | TENANT through `postJob` | CONTENT | ADMIN | approve, reject: CONTENT · close: TENANT, CONTENT · expire: system |
| StartupApplication | APPLICANT (own), INTAKE | APPLICANT through `applyToProgramme` | – | – | screen, shortlist, invite, accept, decline: INTAKE · withdraw: APPLICANT, INTAKE |
| SpaceApplication | APPLICANT (own), ESTATE | APPLICANT through `applyForSpace` | – | – | review, siteVisit, offer, decline: ESTATE · acceptOffer: APPLICANT · withdraw: APPLICANT |
| VisitRequest | APPLICANT (own), ESTATE | APPLICANT through `requestVisit` | – | – | confirm, complete, noShow: ESTATE · cancel: APPLICANT, ESTATE |
| VenueBooking | APPLICANT (own), ESTATE | APPLICANT through `requestVenue` | – | – | confirm, decline: ESTATE · cancel: APPLICANT, ESTATE · complete: system |
| Enquiry | APPLICANT (own), CONTENT | APPLICANT through `sendEnquiry` | – | – | reply, close: CONTENT |
| Applicant | APPLICANT (own), STAFF | registration | APPLICANT (own: phone, city, organisation) | – | – |

## Public fields (anonymous API)

- Programme, ProgrammePart, Offering, Stat, Milestone, Faq, Resource, Partner, Person, Venue, VenuePhoto and Author: all
  their display fields.
- Tenant: everything except `rep`.
- Article: PUBLISHED rows only, every field except internal ones.
- Job: PUBLISHED rows only, with no `rep` and no `reviewNote`.
- Applicant, TenantRep and every request: none.
