/** @typedef {import('./privacy').PolicyDocument} PolicyDocument */

/** @type {PolicyDocument} */
const accountDeletion = {
  key: 'account-deletion',
  slug: 'account-deletion',
  version: '1.0.0',
  effectiveDate: '2026-12-11',
  status: 'published',
  leadingLanguage: 'en',
  en: {
    title: 'Account deletion — Veversal',
    sections: [
      {
        id: 'app-identity',
        title: 'App and developer',
        paragraphs: [
          'App name: Veversal (mobile apps on Google Play and the App Store, and the website at veversal.com).',
          'Developer / data controller: Veversal EOOD (ВИВЪРСАЛ ЕООД), Sofia, ul. Zlaten Klas 623, 20, Bulgaria.',
          'Contact for privacy and deletion requests: contact@veversal.com.',
        ],
      },
      {
        id: 'in-app',
        title: 'Delete your account in the app (recommended)',
        paragraphs: [
          'If you registered a Veversal client account, you can delete it from inside the app without contacting support.',
        ],
        bullets: [
          'Open Veversal and sign in.',
          'Go to Personal home → profile (account icon).',
          'Scroll to Delete account.',
          'Type the confirmation word shown on screen and confirm.',
          'Partner / shop or organization closure that cannot be completed in-app: email contact@veversal.com from the account address.',
        ],
      },
      {
        id: 'by-email',
        title: 'Request deletion by email',
        paragraphs: [
          'You may also email contact@veversal.com with subject “Account deletion” and the email or phone used for the account. We may ask for a short identity check before completing the request.',
        ],
      },
      {
        id: 'what-happens',
        title: 'What happens after deletion',
        paragraphs: [
          'Client account deletion anonymises the user record, clears client profile personal data where applicable, disables tokens and notifications, and revokes vehicle grants.',
          'Vehicle identifiers and service history needed for repair integrity, plus invoices, tax records, and security logs, may be retained where law or legitimate interest requires — as described in the Privacy Policy.',
        ],
      },
      {
        id: 'related',
        title: 'Related policies',
        paragraphs: [
          'See also: Privacy Policy (/privacy), Terms of Use (/terms), and Support (/support).',
        ],
      },
    ],
  },
  bg: {
    title: 'Изтриване на акаунт — Veversal',
    sections: [
      {
        id: 'app-identity',
        title: 'Приложение и администратор',
        paragraphs: [
          'Име на приложението: Veversal (мобилни приложения в Google Play и App Store, както и сайтът veversal.com).',
          'Администратор / администратор на данни: Veversal EOOD (ВИВЪРСАЛ ЕООД), София, ул. Златен клас 623, 20, България.',
          'Контакт за поверителност и заявки за изтриване: contact@veversal.com.',
        ],
      },
      {
        id: 'in-app',
        title: 'Изтриване от приложението (препоръчително)',
        paragraphs: [
          'Ако имате клиентски акаунт в Veversal, можете да го изтриете от приложението без да пишете на поддръжка.',
        ],
        bullets: [
          'Отворете Veversal и влезте.',
          'Отидете на Личен начален екран → профил (икона на акаунт).',
          'Скролнете до Изтриване на акаунт.',
          'Въведете потвърждаващата дума от екрана и потвърдете.',
          'За партньорски / сервизен или организационен акаунт, който не може да се затвори в приложението: пишете на contact@veversal.com от имейла на акаунта.',
        ],
      },
      {
        id: 'by-email',
        title: 'Заявка по имейл',
        paragraphs: [
          'Можете и да пишете на contact@veversal.com с тема „Изтриване на акаунт“ и имейла или телефона на акаунта. Може да поискаме кратка проверка на самоличност преди да завършим заявката.',
        ],
      },
      {
        id: 'what-happens',
        title: 'Какво се случва след изтриване',
        paragraphs: [
          'При изтриване на клиентски акаунт потребителският запис се анонимизира, личните данни в клиентския профил се изчистват където е приложимо, токените и нотификациите се спират, а достъпите до превозни средства се отнемат.',
          'Идентификатори на превозни средства и сервизна история, нужни за интегритет на ремонтите, както и фактури, данъчни записи и логове за сигурност, може да се запазят когато законът или легитимният интерес го изискват — както е описано в Политиката за поверителност.',
        ],
      },
      {
        id: 'related',
        title: 'Свързани политики',
        paragraphs: [
          'Вижте също: Политика за поверителност (/privacy), Условия за ползване (/terms) и Поддръжка (/support).',
        ],
      },
    ],
  },
};

export default accountDeletion;
