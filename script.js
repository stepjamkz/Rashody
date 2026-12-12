const feedbackForm = document.getElementById('feedback-form');
const feedbackStatus = document.getElementById('feedback-status');
const feedbackPhoneInput = document.getElementById('feedback-phone');
const missingContactError = 'Заполните e-mail или номер телефона';

// Возвращает подсказку для недопустимого имени.
function getFeedbackNameError(name) {
  if (name === '') {
    return 'Введите имя';
  } else if ([...name].length > 30) {
    return 'Имя не длиннее 30 символов';
  } else if (!/^[\p{L} ]+$/u.test(name)) {
    return 'Имя может содержать только буквы';
  }
  return '';
}

// Возвращает подсказку для недопустимого номера телефона.
function getFeedbackPhoneError(phone) {
  if (phone !== '' && !/^\+[0-9]{10,15}$/.test(phone)) {
    return 'Введите номер в международном формате: + и от 10 до 15 цифр, например +77011234567';
  }
  return '';
}

// Возвращает подсказку, если контактов нет или e-mail неверный.
function getFeedbackEmailError(email) {
  if (email === '') {
    if (feedbackPhoneInput.value.trim() === '') {
      return missingContactError;
    }
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@.]+$/.test(email)) {
    return 'Введите корректный e-mail, например name@mail.ru';
  }
  return '';
}

// Возвращает подсказку для пустого или слишком длинного сообщения.
function getFeedbackMessageError(message) {
  if (message === '') {
    return 'Введите сообщение';
  } else if ([...message].length > 200) {
    return 'Сообщение не длиннее 200 символов';
  }
  return '';
}

const feedbackEmailField = {
  input: document.getElementById('feedback-email'),
  error: document.getElementById('feedback-email-error'),
  getError: getFeedbackEmailError,
};

const feedbackFields = [
  { input: document.getElementById('feedback-name'), error: document.getElementById('feedback-name-error'), getError: getFeedbackNameError },
  { input: feedbackPhoneInput, error: document.getElementById('feedback-phone-error'), getError: getFeedbackPhoneError },
  feedbackEmailField,
  { input: document.getElementById('feedback-message'), error: document.getElementById('feedback-message-error'), getError: getFeedbackMessageError },
];

// Проверяет поле и обновляет подсказку и состояние ошибки.
function validateFeedbackField({ input, error, getError }) {
  const message = getError(input.value.trim());
  const isValid = message === '';
  if (error.textContent !== message) {
    error.textContent = message;
  }
  input.setAttribute('aria-invalid', String(!isValid));
  return isValid;
}

// Проверяет форму перед очисткой полей и показом подтверждения.
function submitFeedback(event) {
  event.preventDefault();
  let firstInvalidInput = null;
  for (const field of feedbackFields) {
    const isValid = validateFeedbackField(field);
    if (!isValid && firstInvalidInput === null) {
      firstInvalidInput = field.input;
    }
  }

  if (firstInvalidInput === null) {
    feedbackForm.reset();
    feedbackStatus.textContent = 'Спасибо, сообщение получено';
  } else {
    feedbackStatus.textContent = '';
    if (feedbackEmailField.error.textContent === missingContactError) {
      feedbackEmailField.input.focus();
    } else {
      firstInvalidInput.focus();
    }
  }
}

feedbackForm.addEventListener('submit', submitFeedback);
for (const field of feedbackFields) {
  // Обновляет видимые подсказки с учётом введённого значения.
  function updateFeedbackErrors() {
    if (field.error.textContent !== '') {
      validateFeedbackField(field);
    }
    if (field.input === feedbackPhoneInput && feedbackEmailField.error.textContent === missingContactError) {
      validateFeedbackField(feedbackEmailField);
    }
  }

  field.input.addEventListener('input', updateFeedbackErrors);
}
