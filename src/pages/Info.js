import React from 'react'
import { Link, useLocation } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { SITE_CONTACT, TERMS_LAST_UPDATED } from '../config/site'

const termsSections = [
  {
    id: 'acceptance',
    title: '1. Acceptance of these terms',
    paragraphs: ['These Terms govern access to the DKUT Farm Management System, a platform for Dedan Kimathi University of Technology farm produce information, orders and casual job opportunities. By browsing, registering or using an account, you agree to these Terms and the Privacy Policy. Do not use the platform if you do not agree.'],
  },
  {
    id: 'eligibility',
    title: '2. Eligibility and account registration',
    paragraphs: ['You must be able to enter a binding agreement under applicable Kenyan law to place an order or submit an application. Provide accurate, current information when registering and update it when it changes. Accounts are personal and must not be shared, sold or impersonated.'],
  },
  {
    id: 'security',
    title: '3. Account security and responsibilities',
    paragraphs: ['Keep your password and verification details confidential. You are responsible for activity carried out through your account unless you promptly notify us of suspected unauthorised access. Use the service lawfully, provide truthful information and do not disrupt, probe or attempt to gain unauthorised access to the platform or another account.'],
  },
  {
    id: 'listings',
    title: '4. Produce listings and prices',
    paragraphs: ['Produce descriptions, quantities, availability and prices are provided for information and may change as stock and farm conditions change. A listing is not a guarantee of availability. The price and quantity confirmed at checkout are used to create an order; if an item cannot be supplied, the farm will contact the customer about an appropriate adjustment or cancellation.'],
  },
  {
    id: 'orders',
    title: '5. Orders and payment',
    paragraphs: ['An order request is submitted when checkout completes. The farm may accept, confirm, amend with your agreement, or cancel an order where stock, safety or operational circumstances require it. Payment methods shown at checkout may include M-Pesa and pay on delivery. Follow the payment provider instructions and do not share your PIN or one-time password. Payment confirmation and order confirmation may be separate system events; the order status shown in your account is the current record.'],
  },
  {
    id: 'delivery',
    title: '6. Delivery, collection, cancellations and returns',
    paragraphs: ['Delivery or collection arrangements, timing, location and any applicable fee are shown or agreed during the order process. Provide a reachable phone number and accurate delivery details. You may cancel through the account where the order is still eligible; the available status and any payment or refund steps will be shown in the system. For paid cancelled orders, a refund may require review and processing by the farm or payment provider. Report damaged, incorrect or missing items promptly using the support contact below. Consumer rights that cannot be excluded by law remain unaffected.'],
  },
  {
    id: 'jobs',
    title: '7. Casual job postings and applications',
    paragraphs: ['Job listings describe opportunities and are subject to change or closure. Applying does not guarantee selection, an interview, work or employment. Selection is at the farm’s discretion and may depend on the requirements of the work. Applicants must provide accurate information and may only apply on their own behalf. Any work arrangement and applicable terms will be communicated separately by the farm.'],
  },
  {
    id: 'acceptable-use',
    title: '8. Acceptable use',
    paragraphs: ['Do not submit unlawful, misleading, abusive or harmful content; interfere with service operation; upload malicious code; scrape or harvest personal information; or use the platform to infringe another person’s rights. We may investigate suspected misuse and take proportionate action consistent with applicable law.'],
  },
  {
    id: 'intellectual-property',
    title: '9. Intellectual property',
    paragraphs: ['The platform software, branding, text and other materials are owned by or licensed to the University or the relevant rights holder. You may use the service for its intended purpose but may not copy, modify, distribute or commercially exploit protected materials without permission. User-submitted content remains the submitter’s responsibility; you grant the platform permission to use it only as needed to provide and administer the service.'],
  },
  {
    id: 'privacy',
    title: '10. Data protection and privacy',
    paragraphs: ['Personal data is handled as described in the Privacy Policy and applicable Kenyan data protection law, including the Data Protection Act, 2019. We use reasonable safeguards and limit access to people who need the information for platform operations. See the Privacy Policy for purposes, sharing, retention and how to exercise your rights.'],
  },
  {
    id: 'notifications',
    title: '11. SMS and notifications',
    paragraphs: ['By providing a phone number, you agree that service-related SMS or in-app notifications may be sent about account activity, applications, orders, payments and delivery status. Message delivery depends on mobile networks and third-party providers. Standard network charges may apply. Contact us if you need to update your notification details.'],
  },
  {
    id: 'liability',
    title: '12. Availability and limitation of liability',
    paragraphs: ['We aim to keep the service useful and available but do not guarantee uninterrupted or error-free access. To the extent allowed by law, the University is not liable for indirect or consequential loss arising from use of the platform, third-party network or payment-provider outages, or inaccurate third-party content. Nothing in these Terms excludes liability that cannot lawfully be excluded or limits statutory rights.'],
  },
  {
    id: 'suspension',
    title: '13. Suspension and termination',
    paragraphs: ['We may restrict or suspend an account when reasonably necessary to protect users, the platform, farm operations or legal compliance, including suspected fraud, security risks or a material breach of these Terms. Where practicable, we will provide notice and a way to contact us. You may stop using the service and request account assistance using the contact details below.'],
  },
  {
    id: 'changes',
    title: '14. Changes to these terms',
    paragraphs: ['We may update these Terms to reflect changes in the service, operations or law. The updated date will be shown on this page. Material changes will be communicated through the platform where appropriate. Continued use after an update takes effect indicates acceptance to the extent permitted by law.'],
  },
  {
    id: 'law',
    title: '15. Governing law and contact',
    paragraphs: ['These Terms are governed by the laws of Kenya. Courts in Kenya will have jurisdiction, subject to any mandatory consumer protections. Questions or complaints may be sent to the contact listed below.'],
  },
]

const privacySections = [
  ['data-collected', 'Information we collect', 'We may collect account details such as your name, email address and phone number; information you provide in job applications; produce cart, order, delivery and payment-status records; and technical information needed to secure and operate the service. Payment credentials such as M-Pesa PINs should never be entered into this platform. Payment processing is handled by the relevant provider.'],
  ['purposes', 'How we use information', 'We use personal data to create and secure accounts, display produce and jobs, process orders and applications, provide delivery and payment updates, respond to support requests, prevent misuse, maintain records and meet legal obligations.'],
  ['storage', 'Storage and security', 'Information is stored in the application’s database and service systems. We use access controls and reasonable technical and organisational safeguards, but no online service can guarantee absolute security. Please protect your login credentials and tell us promptly if you suspect account misuse.'],
  ['sharing', 'Sharing', 'We share information only as needed with authorised University farm staff, hosting and database providers, SMS and payment providers, delivery partners, or public authorities where required by law. Providers should receive only the information needed for their service and are subject to applicable safeguards. We do not sell personal information.'],
  ['retention', 'Retention', 'We retain information for as long as needed to operate the service, resolve disputes, maintain financial and operational records, and meet legal requirements. Retention periods depend on the record type and legal obligations. Contact us to ask about a specific record.'],
  ['rights', 'Your rights and choices', 'Subject to applicable law, you may request access to or correction/deletion of personal data, object to or seek restriction of certain processing, or raise a complaint with the relevant Kenyan data protection authority. You may also update account information through the profile page where available. We may need to verify your identity before acting on a request.'],
  ['children', 'Children', 'The platform is not designed for children to create accounts or place orders independently. A parent or guardian should contact the farm if they believe a child has provided personal information.'],
  ['changes', 'Policy updates', 'We may update this Privacy Policy as the service or legal requirements change. The latest revision date appears below.'],
]

const pageContent = {
  about: {
    title: 'About DKUT Farm',
    description: 'DKUT Farm Management System connects customers with farm produce and casual work opportunities.',
  },
  faqs: {
    title: 'Frequently asked questions',
    description: 'For help with an order or account, contact the farm team through the contact information provided by DKUT.',
  },
  'delivery-returns': {
    title: 'Delivery and returns',
    description: 'Delivery details are arranged as part of your order. Please contact the farm team if you have a question about an order or its condition.',
  },
  contact: {
    title: 'Contact DKUT Farm',
    description: `For assistance with produce, orders, or job applications, contact ${SITE_CONTACT.email} or ${SITE_CONTACT.phone}.`,
  },
}

function InfoPage() {
  const { pathname } = useLocation()
  const pageKey = pathname.split('/').filter(Boolean).pop()
  if (pageKey === 'terms') {
    return (
      <article className="legal-page dkut-panel">
        <PageTitle>Terms and Conditions</PageTitle>
        <p className="legal-updated">Last updated: {TERMS_LAST_UPDATED}</p>
        <p className="legal-intro">These Terms apply to the DKUT Farm Management System for produce sales and casual job applications.</p>
        <nav className="legal-toc" aria-label="Terms and Conditions contents">
          <h2>Contents</h2>
          <ol>{termsSections.map((section) => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ol>
        </nav>
        {termsSections.map((section) => (
          <section className="legal-section" id={section.id} key={section.id}>
            <h2>{section.title}</h2>
            {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            {section.id === 'law' && <p>Contact: <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a>; {SITE_CONTACT.phone}; {SITE_CONTACT.address}.</p>}
          </section>
        ))}
        <Link className="legal-back" to="/">Back to DKUT Farm</Link>
      </article>
    )
  }
  if (pageKey === 'privacy') {
    return (
      <article className="legal-page dkut-panel">
        <PageTitle>Privacy Policy</PageTitle>
        <p className="legal-updated">Last updated: {TERMS_LAST_UPDATED}</p>
        <p className="legal-intro">This notice explains how the DKUT Farm Management System handles personal information in connection with produce, orders and casual job services. It is intended to align with the Kenya Data Protection Act, 2019.</p>
        <nav className="legal-toc" aria-label="Privacy Policy contents">
          <h2>Contents</h2>
          <ol>{privacySections.map(([id, title]) => <li key={id}><a href={`#${id}`}>{title}</a></li>)}</ol>
        </nav>
        {privacySections.map(([id, title, text]) => <section className="legal-section" id={id} key={id}><h2>{title}</h2><p>{text}</p></section>)}
        <section className="legal-section" id="contact"><h2>Contact and data requests</h2><p>For privacy questions or requests, email <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a>, call {SITE_CONTACT.phone}, or contact {SITE_CONTACT.dataProtectionContact} at {SITE_CONTACT.address}.</p></section>
        <Link className="legal-back" to="/">Back to DKUT Farm</Link>
      </article>
    )
  }

  const content = pageContent[pageKey] || pageContent.about
  return (
    <>
      <PageTitle>{content.title}</PageTitle>
      <section className="dkut-panel max-w-3xl p-6 sm:p-8">
        <p className="text-sm leading-7 text-gray-700 dark:text-gray-200">{content.description}</p>
        <Link className="mt-6 inline-flex font-semibold text-primary-700 hover:underline dark:text-primary-300" to="/">
          Return to dashboard
        </Link>
      </section>
    </>
  )
}

export default InfoPage
