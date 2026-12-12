const feedbackForm = document.getElementById('feedback-form');
const feedbackStatus = document.getElementById('feedback-status');
const feedbackName = document.getElementById('feedback-name');
const feedbackNameError = document.getElementById('feedback-name-error');

// Проверяет имя и обновляет подсказку под полем.
function validateFeedbackName() {
  const name = feedbackName.value.trim();
  let message = '';

  if (name === '') {
    message = 'Введите имя';
  } else if ([...name].length > 30) {
    message = 'Имя не длиннее 30 символов';
  } else if (!/^[\p{L} ]+$/u.test(name)) {
    message = 'Имя может содержать только буквы';
  }

  const isValid = message === '';
  if (feedbackNameError.textContent !== message) {
    feedbackNameError.textContent = message;
  }
  feedbackName.setAttribute('aria-invalid', String(!isValid));
  return isValid;
}

// Проверяет форму перед очисткой полей и показом подтверждения.
function submitFeedback(event) {
  event.preventDefault();
  if (validateFeedbackName()) {
    feedbackForm.reset();
    feedbackStatus.textContent = 'Спасибо, сообщение получено';
  } else {
    feedbackStatus.textContent = '';
    feedbackName.focus();
  }
}

// Повторно проверяет имя при вводе, пока под полем видна ошибка.
function updateFeedbackNameError() {
  if (feedbackNameError.textContent !== '') {
    validateFeedbackName();
  }
}

feedbackForm.addEventListener('submit', submitFeedback);
feedbackName.addEventListener('input', updateFeedbackNameError);
