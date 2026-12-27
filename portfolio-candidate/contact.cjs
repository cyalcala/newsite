'use strict';

// Single centrally configured contact and credential destination for the
// Cyrus Alcala personal portfolio candidate.
//
// Verified live conflict (flagged in handoff for owner confirmation):
// - Live https://cyrusalcala.com/ (/, /about/, /contact/, /hire/) publicly uses
//   cyrusalcala@gmail.com and https://m.me/cyrusbenedict.
// - Live /assets/Cyrus-Alcala-Resume-2026.pdf lists cyrusalcala@live.com
//   (and a personal phone number, intentionally NOT published on HTML pages).
// - Older cyalcala/newsite src/contact.cjs used a Google Form.
// Preserving the current live website email + Messenger here so the working
// public contact path stays intact while flagging the discrepancy for review.
module.exports = Object.freeze({
  ownerName: 'Cyrus Alcala',
  brandMark: 'CA',
  locationShort: 'Quezon City, PH',
  locationFull: 'Quezon City, Philippines',
  siteUrl: 'https://cyrusalcala.com',
  email: 'cyrusalcala@gmail.com',
  mailtoHref: 'mailto:cyrusalcala@gmail.com?subject=Inquiry%20for%20Cyrus%20Alcala',
  messengerUrl: 'https://m.me/cyrusbenedict',
  messengerHandle: 'm.me/cyrusbenedict',
  resumeUrl: '/assets/Cyrus-Alcala-Resume-2026.pdf',
  certificateUrl: '/assets/Google-AI-Professional-Certificate.pdf',
  courseraVerifyUrl: 'https://www.coursera.org/account/accomplishments/specialization/2VVHEY7DVHBG',
  githubUrl: 'https://github.com/cyalcala',
  linkedinUrl: 'https://www.linkedin.com/in/cyrusalcala/'
});
