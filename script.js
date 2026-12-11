const feedbackForm = document.getElementById('feedback-form');
const feedbackStatus = document.getElementById('feedback-status');

// Очищает форму и показывает подтверждение.
function submitFeedback(event) {
  event.preventDefault();
  feedbackForm.reset();
  feedbackStatus.textContent = 'Спасибо, сообщение получено';
}

feedbackForm.addEventListener("submit", submitFeedback);
